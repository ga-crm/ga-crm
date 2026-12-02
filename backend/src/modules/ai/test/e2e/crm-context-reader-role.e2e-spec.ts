import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Permission, Role } from '../../../../common/rbac.js';
import type { Actor } from '../../../../common/rbac.js';
import { AiModelFactory } from '../../adapters/ai-chat-model.adapter.js';
import type { ChatModelOptions } from '../../adapters/ai-chat-model.adapter.js';
import { AiDb } from '../../crm-context/ai-db.service.js';
import { LeadListService } from '../../../leads/list/lead-list.service.js';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { ScriptedChatModel } from '../../../../../test/support/scripted-chat-model.js';
import type { SeenCall } from '../../../../../test/support/scripted-chat-model.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const UM = '00100003';
type Agent = ReturnType<typeof request.agent>;

const log: SeenCall[] = [];
const fakeFactory = {
  create: (options: ChatModelOptions) =>
    new ScriptedChatModel(
      options,
      (call) => {
        if (call.kind === 'router') return { text: 'LOOKUP' };
        if (call.kind !== 'chat') return { text: '[]' };
        const seen = call.messages.some((message) => message.getType() === 'tool');
        return seen
          ? { text: 'Xong.' }
          : { toolCalls: [{ name: 'list_leads', args: { view: 'all' } }] };
      },
      log,
    ),
};

/**
 * Slice 7b-5 (layer 3 of docs/research/ai-va-goi-thue-bao.md, 3.4.c): the database keeps the AI
 * assistant inside the asker's reach on its own, whatever the code above it does.
 */
describe('AI reader role (e2e, slice 7b-5)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let fcLead: string;
  let umLead: string;
  const actors: Record<string, Actor> = {};

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };

  /** The session's Actor, as the API builds it, for calling AiDb directly. */
  const actorOf = async (key: string, ga = 1): Promise<Actor> => {
    const {
      rows: [user],
    } = await ownerDb().query<{
      id: string;
      tenant_id: string;
      agent_code: string | null;
    }>(`SELECT id, tenant_id, agent_code FROM users WHERE email = $1`, [
      demoEmail(ga, key),
    ]);
    const roles = {
      head: [Role.GAD],
      um: [Role.UM, Role.FC],
      fc: [Role.FC],
      admin: [Role.Admin],
    }[key]!;
    return {
      id: user.id,
      email: demoEmail(ga, key),
      name: key,
      tenantId: user.tenant_id,
      roles,
      agentCode: user.agent_code ?? undefined,
      permissions: roles.includes(Role.GAD) ? [Permission.LeadsManage] : [],
      reach: roles.includes(Role.GAD) ? 'TENANT' : 'OWN',
    } as unknown as Actor;
  };

  const lead = async (fullName: string, phone: string, agentCode: string) =>
    (
      await head
        .post(`${API}/leads`)
        .send({
          fullName,
          phone,
          source: 'Facebook',
          consent: true,
          assignedAgentCode: agentCode,
        })
        .expect(201)
    ).body.id as string;

  beforeAll(async () => {
    app = await startApp((builder) =>
      builder.overrideProvider(AiModelFactory).useValue(fakeFactory),
    );
    await seedDemoData(app, PASSWORD);
    [head, fc] = await Promise.all([as('head'), as('fc')]);
    fcLead = await lead('Khách Của FC', '0935000111', FC);
    umLead = await lead('Khách Của UM', '0935000222', UM);
    for (const key of ['head', 'um', 'fc', 'admin'])
      actors[key] = await actorOf(key);
    actors.head2 = await actorOf('head', 2);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  const count = (who: string, table: 'leads' | 'clients') =>
    app
      .get(AiDb)
      .run(actors[who], async (db) => {
        const [row] = (await db.query(
          `SELECT count(*)::int AS n FROM ${table}`,
        )) as { n: number }[];
        return row.n;
      });

  it('crm_ai cannot read names, phones or birth dates, and cannot write', async () => {
    const aiDb = app.get(AiDb);
    for (const column of ['phone', 'full_name', 'email', 'dob'])
      await expect(
        aiDb.run(actors.head, (db) =>
          db.query(`SELECT ${column} FROM leads LIMIT 1`),
        ),
      ).rejects.toThrow(/permission denied/);
    await expect(
      aiDb.run(actors.head, (db) => db.query(`SELECT name, phone FROM clients LIMIT 1`)),
    ).rejects.toThrow(/permission denied/);
    await expect(
      aiDb.run(actors.head, (db) => db.query(`SELECT * FROM ai_messages LIMIT 1`)),
    ).rejects.toThrow(/permission denied/);
    await expect(
      aiDb.run(actors.head, (db) =>
        db.query(`UPDATE leads SET assigned_agent_code = NULL`),
      ),
    ).rejects.toThrow(/read-only|permission denied/);
  });

  it('a query without any filter still returns only the asker’s reach', async () => {
    // LEAD-6: the director sees the GA; everyone else their own leads (decided 27/11/2026)
    expect(await count('head', 'leads')).toBe(2);
    expect(await count('fc', 'leads')).toBe(1);
    expect(await count('um', 'leads')).toBe(1);
    // Decided 30/11/2026: the administrator's assistant reads nothing
    expect(await count('admin', 'leads')).toBe(0);
    // Rule 1: another GA sees none of these
    expect(await count('head2', 'leads')).toBe(0);
    const visible = await app.get(AiDb).leads(actors.fc, [fcLead, umLead]);
    expect([...visible]).toEqual([fcLead]);
  });

  it('decided 26/11/2026: a supporter may read the lead they support', async () => {
    await ownerDb().query(
      `INSERT INTO lead_supporters (tenant_id, lead_id, user_id, added_by)
       VALUES ($1, $2, $3, $3)`,
      [actors.fc.tenantId, umLead, actors.fc.id],
    );
    expect(await count('fc', 'leads')).toBe(2);
    await ownerDb().query(`DELETE FROM lead_supporters WHERE lead_id = $1`, [
      umLead,
    ]);
    expect(await count('fc', 'leads')).toBe(1);
  });

  it('a service that forgets its filter still cannot hand the AI another person’s lead', async () => {
    await head
      .put(`${API}/ai/admin/keys/gemini`)
      .send({ apiKey: 'AIzaGoodKey-1234' })
      .expect(200);
    await head
      .put(`${API}/ai/admin/settings`)
      .send({
        enabled: true,
        tiers: {
          FAST: { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
          BALANCED: { provider: 'gemini', model: 'gemini-3.8-flash' },
          DEEP: { provider: 'gemini', model: 'gemini-3.1-pro-preview' },
        },
        router: { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
        monthlyTokenLimit: 0,
      })
      .expect(204);

    // Simulate the bug: the lead list ignores the asker's reach
    const leads = app.get(LeadListService);
    const list = leads.list.bind(leads);
    leads.list = (actor, query) =>
      list(
        {
          ...actor,
          roles: [Role.GAD],
          permissions: [...actor.permissions, Permission.LeadsManage],
        },
        query,
      );
    try {
      const { id } = (
        await fc
          .post(`${API}/ai/conversations`)
          .send({ agentId: 'ASSISTANT', context: 'GENERAL' })
          .expect(201)
      ).body as { id: string };
      log.length = 0;
      await fc
        .post(`${API}/ai/conversations/${id}/messages`)
        .send({ text: 'Tôi có những lead nào?' })
        .buffer(true)
        .parse((res, done) => {
          res.on('data', () => undefined);
          res.on('end', () => done(null, ''));
        })
        .expect(200);
      const last = log.filter((call) => call.kind === 'chat').at(-1)!;
      const result = last.messages.find((message) => message.getType() === 'tool')!;
      const parsed = JSON.parse(result.text) as { total: number; leads: unknown[] };
      expect(parsed.leads).toHaveLength(1);
      expect(parsed.total).toBe(1);
      // Only the FC's own lead was read and audited
      const { rows } = await ownerDb().query<{ meta: { count: number } }>(
        `SELECT meta FROM audit_events WHERE action = 'AI_READ' AND meta->>'conversationId' = $1`,
        [id],
      );
      expect(rows.map((row) => row.meta.count)).toEqual([1]);
    } finally {
      leads.list = list;
    }
  });
});
