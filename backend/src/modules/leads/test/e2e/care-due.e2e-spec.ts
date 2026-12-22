import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { RemindersJob } from '../../../work/work.api.js';
import { LeadReleaseService } from '../../assignment/lead-release.service.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const DAY = 86_400_000;
type Agent = ReturnType<typeof request.agent>;
type Option = {
  id: string;
  kind: string;
  code: string;
  careEveryDays: number | null;
};
type Notice = { type: string; data: { count?: number }; link: string };

/**
 * Decided 22/12/2026 (owner): each care result says how often the agent must log care for a lead
 * that has it ("cập nhật tối thiểu N ngày 1 lần"); a lead with none yet goes by "Đang chăm sóc". A
 * lead past it is flagged in the list, its agent and their line manager are told each morning, and
 * it goes back to the pool only that many days after the GA's usual idle days.
 */
describe('Care cadence of the care results (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let um: Agent;
  let head2: Agent;
  let tenantId: string;
  let phones = 0;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const options = async (agent: Agent) =>
    (await agent.get(`${API}/lead-options`).expect(200)).body.items as Option[];
  const care = async (code: string) =>
    (await options(head)).find(
      (item) => item.kind === 'care_status' && item.code === code,
    )!;
  /** A lead given to the FC, with its care result, cared for or assigned `days` ago. */
  const lead = async (careStatus: string | null, days: number) => {
    phones += 1;
    const id = (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: `Khách Chu Kỳ ${phones}`,
          phone: `09140000${String(phones).padStart(2, '0')}`,
          source: 'Facebook',
          assignedAgentCode: FC,
        })
        .expect(201)
    ).body.id as string;
    const at = new Date(Date.now() - days * DAY);
    await ownerDb().query(
      `UPDATE leads SET care_status = $2, assigned_at = $3::timestamptz,
              last_contact_at = CASE WHEN $2::text IS NULL THEN NULL ELSE $3::timestamptz END
        WHERE id = $1`,
      [id, careStatus, at],
    );
    return id;
  };
  const dueIds = async (agent: Agent) =>
    (
      (await agent.get(`${API}/leads`).query({ careDue: '1' }).expect(200)).body
        .items as { id: string; careDue: boolean }[]
    ).map((item) => item.id);

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, um, head2] = [
      await as('head'),
      await as('fc'),
      await as('um'),
      await as('head', 2),
    ];
    tenantId = (
      await ownerDb().query<{ tenant_id: string }>(
        'SELECT tenant_id FROM users WHERE email = $1',
        [demoEmail(1, 'fc')],
      )
    ).rows[0].tenant_id;
  });
  afterAll(() => stopApp(app));

  it('every GA starts with the owner example, on care results only', async () => {
    expect((await care('HIGH_POTENTIAL')).careEveryDays).toBe(2);
    expect((await care('LOW_POTENTIAL')).careEveryDays).toBe(30);
    expect((await care('CARING')).careEveryDays).toBe(3);
    expect((await care('WON')).careEveryDays).toBeNull();
    for (const item of await options(head))
      if (item.kind !== 'care_status') expect(item.careEveryDays).toBeNull();
  });

  it('the GA director sets it on a care result, from 1 to 365 days, or clears it', async () => {
    const high = await care('HIGH_POTENTIAL');
    for (const careEveryDays of [0, 366, 1.5, '3'])
      expect(
        (
          await head
            .patch(`${API}/lead-options/${high.id}`)
            .send({ careEveryDays })
            .expect(400)
        ).body.error,
      ).toBe('invalid_input');
    await fc
      .patch(`${API}/lead-options/${high.id}`)
      .send({ careEveryDays: 5 })
      .expect(403);
    // TEN-7: another GA's value looks missing
    await head2
      .patch(`${API}/lead-options/${high.id}`)
      .send({ careEveryDays: 5 })
      .expect(404);
    await head
      .patch(`${API}/lead-options/${high.id}`)
      .send({ careEveryDays: 7 })
      .expect(200);
    expect((await care('HIGH_POTENTIAL')).careEveryDays).toBe(7);
    await head
      .patch(`${API}/lead-options/${high.id}`)
      .send({ careEveryDays: null })
      .expect(200);
    expect((await care('HIGH_POTENTIAL')).careEveryDays).toBeNull();
    await head
      .patch(`${API}/lead-options/${high.id}`)
      .send({ careEveryDays: 2 })
      .expect(200);
    // Another list's value keeps none
    const interest = (await options(head)).find(
      (item) => item.kind === 'interest',
    )!;
    await head
      .patch(`${API}/lead-options/${interest.id}`)
      .send({ careEveryDays: 4 })
      .expect(200);
    expect(
      (await options(head)).find((item) => item.id === interest.id)!
        .careEveryDays,
    ).toBeNull();
  });

  it('the list flags a lead past the cadence of its care result, no result going by "Đang chăm sóc"', async () => {
    const high = await lead('HIGH_POTENTIAL', 3);
    const highFresh = await lead('HIGH_POTENTIAL', 1);
    const low = await lead('LOW_POTENTIAL', 10);
    const none = await lead(null, 4);
    const noneFresh = await lead(null, 2);
    const won = await lead('WON', 50);
    const due = await dueIds(fc);
    expect(due).toEqual(expect.arrayContaining([high, none]));
    for (const id of [highFresh, low, noneFresh, won])
      expect(due).not.toContain(id);
    const rows = (
      await fc.get(`${API}/leads`).query({ pageSize: '50' }).expect(200)
    ).body.items as { id: string; careDue: boolean }[];
    expect(rows.find((row) => row.id === high)!.careDue).toBe(true);
    expect(rows.find((row) => row.id === low)!.careDue).toBe(false);
    const counts = (await fc.get(`${API}/leads/counts`).expect(200)).body;
    expect(counts.careDue).toBe(due.length);
    // Logging care restarts the days
    await fc
      .post(`${API}/leads/${high}/care`)
      .send({ kind: 'CALL', result: 'TALKED', next: 'TOMORROW' })
      .expect(201);
    expect(await dueIds(fc)).not.toContain(high);
    // TEN-7: GA-2 sees none of them
    expect(await dueIds(head2)).not.toContain(none);
  });

  it('each morning the agent, their line manager, the GA director and Admin are told, and the list opens', async () => {
    await lead('HIGH_POTENTIAL', 5);
    const morning = new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10);
    await app.get(RemindersJob).tick(new Date(`${morning}T08:00:00+07:00`));
    const notices = async (agent: Agent, type: string) =>
      (
        (
          await agent
            .get(`${API}/notifications`)
            .query({ pageSize: '50' })
            .expect(200)
        ).body.items as Notice[]
      ).filter((item) => item.type === type);
    const mine = await notices(fc, 'LEAD_CARE_DUE');
    expect(mine).toHaveLength(1);
    expect(mine[0].data.count).toBeGreaterThan(1);
    expect(mine[0].link).toBe('/leads?tab=careDue');
    const team = await notices(um, 'TEAM_CARE_DUE');
    expect(team).toHaveLength(1);
    expect(team[0].data.count).toBeGreaterThan(1);
    // Decided 22/12/2026 (owner): the GA director and Admin are told of the whole GA too
    for (const agent of [head, await as('admin')])
      expect(await notices(agent, 'TEAM_CARE_DUE')).toMatchObject([
        { link: '/leads?tab=careDue' },
      ]);
    expect(await notices(head2, 'TEAM_CARE_DUE')).toHaveLength(0);
  });

  it('a lead with a cadence goes back to the pool only that many days after the idle days', async () => {
    const kept = await lead('LOW_POTENTIAL', 45);
    const gone = await lead('LOW_POTENTIAL', 61);
    const plain = await lead(null, 31);
    const late = await lead(null, 34);
    const released = await app
      .get(LeadReleaseService)
      .releaseIdle({ tenantId }, new Date());
    expect(released).toEqual(expect.arrayContaining([gone, late]));
    expect(released).not.toContain(kept);
    expect(released).not.toContain(plain);
  });
});
