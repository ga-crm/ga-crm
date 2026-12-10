import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;
type Preview = {
  items: { agentCode: string; name: string; leads: number }[];
  total: number;
};

/**
 * Decided 10/12/2026 (owner): the leads an agent uploads are that agent's. The unassigned leads agents
 * imported before that rule go back to them in one step taken by the GA director or Admin.
 */
describe('Handing imported leads back to their importers (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let head2: Agent;
  let phone = 913_500_000;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const userId = async (key: string) =>
    (
      await ownerDb().query<{ id: string }>(
        `SELECT id FROM users WHERE email = $1`,
        [demoEmail(1, key)],
      )
    ).rows[0].id;
  /** A lead in the GA's pool, as an import by `importer` left it. */
  const imported = async (importer: string) => {
    const { body } = await head
      .post(`${API}/leads`)
      .send({
        fullName: `Khách ${phone}`,
        phone: `0${phone++}`,
        source: 'Facebook',
        consent: true,
      })
      .expect(201);
    const id = body.id as string;
    await ownerDb().query(
      `UPDATE leads SET origin = 'IMPORT', created_by = $2, assigned_agent_code = NULL WHERE id = $1`,
      [id, await userId(importer)],
    );
    await ownerDb().query(
      `DELETE FROM lead_history WHERE lead_id = $1 AND field = 'assignee'`,
      [id],
    );
    return id;
  };
  const preview = async (agent: Agent = head) =>
    (await agent.get(`${API}/leads/uploader-handback`).expect(200))
      .body as Preview;
  const assignee = async (id: string) =>
    (
      await ownerDb().query<{ assigned_agent_code: string | null }>(
        `SELECT assigned_agent_code FROM leads WHERE id = $1`,
        [id],
      )
    ).rows[0].assigned_agent_code;

  const ids: Record<string, string> = {};

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, head2] = await Promise.all([
      as('head'),
      as('fc'),
      as('head', 2),
    ]);
    ids.first = await imported('fc');
    ids.second = await imported('fc');
    // An import by someone who runs the GA was meant to be handed out, so it stays in the pool
    ids.admins = await imported('admin');
    // A lead the director already took back from someone stays where the director put it
    ids.unassigned = await imported('fc');
    await ownerDb().query(
      `INSERT INTO lead_history (tenant_id, lead_id, field, old_value, new_value, changed_at)
       SELECT tenant_id, id, 'assignee', '00100003', NULL, now() FROM leads WHERE id = $1`,
      [ids.unassigned],
    );
    // So does a lead released back to the pool
    ids.released = await imported('fc');
    await ownerDb().query(
      `UPDATE leads SET released_at = now(), released_from = '00100003' WHERE id = $1`,
      [ids.released],
    );
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('decided 10/12/2026: an agent cannot see or run it', async () => {
    await fc.get(`${API}/leads/uploader-handback`).expect(403);
    await fc.post(`${API}/leads/uploader-handback`).expect(403);
  });

  it('TEN-7: another GA sees none of these leads', async () => {
    expect(await preview(head2)).toEqual({ items: [], total: 0 });
    expect(
      (await head2.post(`${API}/leads/uploader-handback`).expect(201)).body,
    ).toEqual({ assigned: 0, agents: 0 });
    expect(await assignee(ids.first)).toBeNull();
  });

  it('decided 10/12/2026: lists, per importer, only the leads nobody has handled since the import', async () => {
    expect(await preview()).toEqual({
      items: [{ agentCode: FC, name: expect.any(String), leads: 2 }],
      total: 2,
    });
  });

  it('decided 10/12/2026: hands them back as an assignment (LEAD-22), audited per lead (AUD)', async () => {
    expect(
      (await head.post(`${API}/leads/uploader-handback`).expect(201)).body,
    ).toEqual({ assigned: 2, agents: 1 });
    expect(await assignee(ids.first)).toBe(FC);
    expect(await assignee(ids.second)).toBe(FC);
    for (const id of [ids.admins, ids.unassigned, ids.released])
      expect(await assignee(id)).toBeNull();

    const { rows: history } = await ownerDb().query(
      `SELECT new_value FROM lead_history WHERE lead_id = ANY($1) AND field = 'assignee'`,
      [[ids.first, ids.second]],
    );
    expect(history).toEqual([{ new_value: FC }, { new_value: FC }]);
    const { rows: audit } = await ownerDb().query(
      `SELECT count(*)::int AS n FROM audit_events WHERE action = 'ASSIGN' AND entity_id = ANY($1)`,
      [[ids.first, ids.second]],
    );
    expect(audit[0].n).toBe(2);
    const { rows: tasks } = await ownerDb().query(
      `SELECT agent_code FROM tasks WHERE lead_id = ANY($1) AND source = 'AUTO_ASSIGN'`,
      [[ids.first, ids.second]],
    );
    expect(tasks).toEqual([{ agent_code: FC }, { agent_code: FC }]);

    expect(await preview()).toEqual({ items: [], total: 0 });
  });
});
