import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { withClientCode } from '../../../../../test/support/clients.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const HEAD = '00100001';
const BM = '00100002';
const UM = '00100003';
const FC = '00100004';
const NEW = '00100099';
type Agent = ReturnType<typeof request.agent>;

/**
 * Decided 13/12/2026 (owner): changing an account's agent code moves the leads, clients, policies,
 * tasks and pending requests under the old code to the new one, so the person keeps their work. The
 * agent on the tree takes the new code with its place and team, and the account stays active.
 */
describe("Changing an account's agent code (e2e)", () => {
  let app: INestApplication;
  let head: Agent;
  let leadId: string;
  let clientId: string;
  let umId: string;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const one = async <T>(sql: string, params: unknown[]) =>
    (await ownerDb().query(sql, params)).rows[0] as T;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    head = await as('head');
    leadId = (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: 'Lead Của Trưởng Nhóm',
          phone: '0912000401',
          source: 'Facebook',
          consent: true,
          assignedAgentCode: UM,
        })
        .expect(201)
    ).body.id as string;
    clientId = (
      await head
        .post(`${API}/clients`)
        .send(
          withClientCode({
            policyNo: '710000401',
            role: 'PO',
            name: 'Khách Của Trưởng Nhóm',
            agentCode: UM,
          }),
        )
        .expect(201)
    ).body.id as string;
    umId = (
      await one<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [
        demoEmail(1, 'um'),
      ])
    ).id;
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('shows what would move before the code changes', async () => {
    const { body } = await head
      .get(`${API}/users/${umId}/code-change`)
      .expect(200);
    expect(body.agentCode).toBe(UM);
    expect(body.counts.leads).toBeGreaterThanOrEqual(1);
    expect(body.counts.clients).toBeGreaterThanOrEqual(1);
    expect(body.counts.policies).toBeGreaterThanOrEqual(1);
    // The account is not disabled, so it is not counted
    expect(body.counts).not.toHaveProperty('accounts');
  });

  it('needs users.manage; TEN-7: GA-2 gets 404', async () => {
    const fc = await as('fc');
    await fc.get(`${API}/users/${umId}/code-change`).expect(403);
    const otherHead = await as('head', 2);
    await otherHead.get(`${API}/users/${umId}/code-change`).expect(404);
    await otherHead
      .patch(`${API}/users/${umId}`)
      .send({ agentCode: NEW })
      .expect(404);
  });

  it('moves the work to the new code and keeps the agent in its place', async () => {
    const before = await one<{ at: Date; by: string }>(
      `SELECT assigned_at AS at, assigned_by AS by FROM leads WHERE id = $1`,
      [leadId],
    );
    const { body } = await head
      .patch(`${API}/users/${umId}`)
      .send({ agentCode: NEW })
      .expect(200);
    expect(body.agentCode).toBe(NEW);
    expect(body.addedToTree).toBe(false);
    expect(body.moved.leads).toBeGreaterThanOrEqual(1);
    expect(body.moved.clients).toBeGreaterThanOrEqual(1);
    const tenantId = (
      await one<{ id: string }>(
        `SELECT tenant_id AS id FROM users WHERE id = $1`,
        [umId],
      )
    ).id;

    // The lead follows the code, keeps when and by whom it was assigned, and records the change
    const lead = await one<{ code: string; at: Date; by: string }>(
      `SELECT assigned_agent_code AS code, assigned_at AS at, assigned_by AS by
         FROM leads WHERE id = $1`,
      [leadId],
    );
    expect(lead).toEqual({ code: NEW, at: before.at, by: before.by });
    expect(
      await one<{ count: number }>(
        `SELECT count(*)::int AS count FROM lead_history
          WHERE lead_id = $1 AND field = 'assignee' AND old_value = $2 AND new_value = $3`,
        [leadId, UM, NEW],
      ),
    ).toEqual({ count: 1 });

    // The client and its policy (CUS-4)
    const client = await one<{ visible: string[]; owners: string[] }>(
      `SELECT visible_agent_codes AS visible, owner_agent_codes AS owners
         FROM clients WHERE id = $1`,
      [clientId],
    );
    expect(client.visible).toContain(NEW);
    expect(client.visible).not.toContain(UM);
    expect(client.owners).toContain(NEW);
    const policy = await one<{
      codes: string[];
      agents: { agentCode: string }[];
    }>(
      `SELECT current_agent_codes AS codes, agents FROM policies
        WHERE tenant_id = $1 AND policy_no = '710000401'`,
      [tenantId],
    );
    expect(policy.codes).toEqual([NEW]);
    expect(policy.agents.map((agent) => agent.agentCode)).toEqual([NEW]);

    // Nothing is left under the old code
    expect(
      await one<{ leads: number; tasks: number }>(
        `SELECT (SELECT count(*)::int FROM leads WHERE tenant_id = $1 AND assigned_agent_code = $2) AS leads,
                (SELECT count(*)::int FROM tasks WHERE tenant_id = $1 AND agent_code = $2) AS tasks`,
        [tenantId, UM],
      ),
    ).toEqual({ leads: 0, tasks: 0 });

    // SCOPE-1: the agent took the new code with its manager and its team
    const items = (await head.get(`${API}/agents/tree`).expect(200)).body
      .items as {
      agentCode: string;
      managerCode: string | null;
      ancestors: string[];
    }[];
    expect(items.map((item) => item.agentCode)).not.toContain(UM);
    expect(items.find((item) => item.agentCode === NEW)?.managerCode).toBe(BM);
    expect(items.find((item) => item.agentCode === FC)?.ancestors).toEqual([
      HEAD,
      BM,
      NEW,
    ]);

    // The account stays active and still reaches its lead and client
    expect(
      await one<{ status: string }>(`SELECT status FROM users WHERE id = $1`, [
        umId,
      ]),
    ).toEqual({ status: 'ACTIVE' });
    const um = await as('um');
    await um.get(`${API}/leads/${leadId}`).expect(200);
    await um.get(`${API}/clients/${clientId}`).expect(200);

    // AUD-3: audited in the same transaction, with what moved
    const audit = await one<{ meta: { moved?: { leads: number } } }>(
      `SELECT meta FROM audit_events
        WHERE tenant_id = $1 AND entity = 'user' AND entity_id = $2
        ORDER BY at DESC LIMIT 1`,
      [tenantId, umId],
    );
    expect(audit.meta.moved?.leads).toBeGreaterThanOrEqual(1);
    expect(
      await one<{ count: number }>(
        `SELECT count(*)::int AS count FROM audit_events
          WHERE tenant_id = $1 AND action = 'UPDATE' AND entity = 'agent' AND entity_id = $2`,
        [tenantId, NEW],
      ),
    ).toEqual({ count: 1 });
  });

  it('moves nothing when only the name changes', async () => {
    const { body } = await head
      .patch(`${API}/users/${umId}`)
      .send({ name: 'Trưởng Nhóm Đổi Tên' })
      .expect(200);
    expect(body).not.toHaveProperty('moved');
    expect(body.agentCode).toBe(NEW);
  });
});
