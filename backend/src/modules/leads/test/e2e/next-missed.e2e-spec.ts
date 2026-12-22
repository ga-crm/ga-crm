import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { RemindersJob } from '../../../work/work.api.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const DAY = 86_400_000;
type Agent = ReturnType<typeof request.agent>;
type Row = { id: string; nextMissed: boolean };
type Sheet = {
  total: { nextMissed: number };
  items: { agentCode: string | null; nextMissed: number }[];
};

/**
 * Decided 22/12/2026 (owner): a lead whose promised day is over with no care logged since is
 * "Quá hẹn chưa cập nhật": a tab of the list, a column of "Báo cáo lead", and each morning a notice
 * to its agent, the managers above, the GA director and Admin.
 */
describe('Leads past their promised day (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let admin: Agent;
  let bm: Agent;
  let um: Agent;
  let fc: Agent;
  let head2: Agent;
  let missed: string;
  let phones = 0;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  /** A lead of the FC, given and cared for 10 days ago, with its promise `days` ago. */
  const lead = async (days: number) => {
    phones += 1;
    const id = (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: `Khách Quá Hẹn ${phones}`,
          phone: `09150000${String(phones).padStart(2, '0')}`,
          source: 'Facebook',
          assignedAgentCode: FC,
        })
        .expect(201)
    ).body.id as string;
    await fc
      .patch(`${API}/leads/${id}`)
      .send({ nextActionAt: new Date(Date.now() - days * DAY).toISOString() })
      .expect(200);
    await ownerDb().query(
      `UPDATE leads SET assigned_at = now() - interval '10 days',
              first_contact_at = now() - interval '10 days',
              last_contact_at = now() - interval '10 days', stage = 'CONTACTED'
        WHERE id = $1`,
      [id],
    );
    return id;
  };
  const missedIds = async (agent: Agent) =>
    (
      (
        await agent
          .get(`${API}/leads`)
          .query({ nextMissed: '1', pageSize: '50' })
          .expect(200)
      ).body.items as Row[]
    ).map((row) => row.id);
  const sheet = async (agent: Agent) =>
    (await agent.get(`${API}/leads/tracking`).expect(200)).body as Sheet;
  const notices = async (agent: Agent, type: string) =>
    (
      (
        await agent
          .get(`${API}/notifications`)
          .query({ pageSize: '50' })
          .expect(200)
      ).body.items as { type: string; data: { count: number }; link: string }[]
    ).filter((item) => item.type === type);

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, admin, bm, um, fc, head2] = [
      await as('head'),
      await as('admin'),
      await as('bm'),
      await as('um'),
      await as('fc'),
      await as('head', 2),
    ];
  });
  afterAll(() => stopApp(app));

  it('the list, its tab count and the report count the same leads; GA-2 sees none (TEN-7)', async () => {
    missed = await lead(2);
    const today = await lead(0);
    const ahead = await lead(-2);
    for (const agent of [fc, um, bm, admin, head]) {
      const ids = await missedIds(agent);
      expect(ids).toContain(missed);
      expect(ids).not.toContain(today);
      expect(ids).not.toContain(ahead);
      const counts = (await agent.get(`${API}/leads/counts`).expect(200)).body;
      expect(counts.nextMissed).toBe(ids.length);
    }
    const rows = (
      await fc.get(`${API}/leads`).query({ pageSize: '50' }).expect(200)
    ).body.items as Row[];
    expect(rows.find((row) => row.id === missed)!.nextMissed).toBe(true);
    expect(rows.find((row) => row.id === today)!.nextMissed).toBe(false);
    // The column of the report, and the leads one of its counts opens
    for (const agent of [head, um]) {
      const data = await sheet(agent);
      const row = data.items.find((item) => item.agentCode === FC)!;
      const opened = (
        await agent
          .get(`${API}/leads`)
          .query({ assignee: FC, metric: 'nextMissed' })
          .expect(200)
      ).body as { total: number };
      expect(row.nextMissed).toBe(opened.total);
      expect(row.nextMissed).toBeGreaterThan(0);
    }
    expect(await missedIds(head2)).toHaveLength(0);
    expect((await sheet(head2)).total.nextMissed).toBe(0);
    await fc.get(`${API}/leads`).query({ nextMissed: 'yes' }).expect(400);
  });

  it('ticking the reminder task off does not clear it; logging care does', async () => {
    const id = await lead(3);
    await ownerDb().query(
      `UPDATE tasks SET status = 'DONE' WHERE lead_id = $1`,
      [id],
    );
    expect(await missedIds(fc)).toContain(id);
    await fc
      .post(`${API}/leads/${id}/care`)
      .send({ kind: 'CALL', result: 'TALKED', next: 'TOMORROW' })
      .expect(201);
    expect(await missedIds(fc)).not.toContain(id);
  });

  it('rule 12: a refusal before the promised day ends the promise and its task', async () => {
    const id = await lead(-2);
    await fc
      .post(`${API}/leads/${id}/care`)
      .send({ kind: 'CALL', result: 'REFUSED' })
      .expect(201);
    const { lead: after } = (await fc.get(`${API}/leads/${id}`).expect(200))
      .body as { lead: { nextActionAt: string | null } };
    expect(after.nextActionAt).toBeNull();
    const { rows } = await ownerDb().query<{ status: string }>(
      `SELECT status FROM tasks WHERE lead_id = $1 AND source = 'NEXT_ACTION'`,
      [id],
    );
    expect(rows.every((task) => task.status !== 'OPEN')).toBe(true);
  });

  it('each morning the agent, the managers above, the director and Admin are told, once', async () => {
    await lead(4);
    const day = new Date(Date.now() + DAY).toISOString().slice(0, 10);
    for (const hour of ['08:00', '09:00'])
      await app.get(RemindersJob).tick(new Date(`${day}T${hour}:00+07:00`));
    const mine = await notices(fc, 'LEAD_NEXT_MISSED');
    expect(mine).toHaveLength(1);
    expect(mine[0].data.count).toBeGreaterThan(1);
    expect(mine[0].link).toBe('/leads?tab=nextMissed');
    for (const agent of [um, bm, admin, head]) {
      const told = await notices(agent, 'TEAM_NEXT_MISSED');
      expect(told).toHaveLength(1);
      expect(told[0].data.count).toBe(mine[0].data.count);
      expect(told[0].link).toBe('/leads?tab=nextMissed');
    }
    expect(await notices(fc, 'TEAM_NEXT_MISSED')).toHaveLength(0);
    expect(await notices(head2, 'TEAM_NEXT_MISSED')).toHaveLength(0);
  });
});
