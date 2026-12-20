import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const GAD = '00100001';
const BM = '00100002';
const UM = '00100003';
const FC = '00100004';
/** A FC under the BM, outside the UM's line. */
const PEER = '00100093';
type Agent = ReturnType<typeof request.agent>;
interface Row {
  key: string;
  depth: number;
  groupKind: string | null;
  values: Record<string, number>;
}

const TODAY = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

/** Chapter 13: R1, R2 and R8 in the agent-tree layout (slice 6a). */
describe('Reports (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let um: Agent;
  let admin: Agent;
  let head2: Agent;
  const leadIds: string[] = [];

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const report = async (agent: Agent, name: string) =>
    (
      await agent
        .get(`${API}/reports/${name}`)
        .query({ from: TODAY, to: TODAY })
        .expect(200)
    ).body as { rows: Row[]; total: Record<string, number> };
  const row = (rows: Row[], key: string) =>
    rows.find((item) => item.key === key)?.values ?? {};

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, um, admin, head2] = await Promise.all([
      as('head'),
      as('fc'),
      as('um'),
      as('admin'),
      as('head', 2),
    ]);
    await head
      .post(`${API}/agents`)
      .send({
        agentCode: PEER,
        name: 'FC Nhánh Khác',
        rank: 'FC',
        status: 'Đang hoạt động',
        startDate: '2024-01-01',
        managerCode: BM,
      })
      .expect(201);
    for (const [phone, agentCode] of [
      ['0911000001', FC],
      ['0911000002', FC],
      ['0911000003', UM],
      ['0911000004', PEER],
      ['0911000005', undefined],
    ])
      leadIds.push(
        (
          await head
            .post(`${API}/leads`)
            .send({
              fullName: `Lead ${phone}`,
              phone,
              source: 'Facebook',
              consent: true,
              ...(agentCode && { assignedAgentCode: agentCode }),
            })
            .expect(201)
        ).body.id,
      );
    // A timed CRM contact, and an interest that counts as an opportunity
    await fc
      .post(`${API}/leads/${leadIds[0]}/activities`)
      .send({ type: 'CALL', note: 'Gọi lần đầu' })
      .expect(201);
    await fc
      .patch(`${API}/leads/${leadIds[0]}`)
      .send({ interest: 'LIFE', careStatus: 'LOW_POTENTIAL' })
      .expect(200);
    // An untouched lead given out three days ago is overdue (LEAD-29)
    await connection
      .collection('leads')
      .updateOne(
        { _id: leadIds[1] },
        { $set: { assignedAt: new Date(Date.now() - 3 * 86_400_000) } },
      );
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('test 46 + R1: the tree with group totals and the manager on a row of their own; unassigned for whoever sees every lead', async () => {
    const { rows, total } = await report(head, 'conversion');
    expect(rows.map((item) => [item.key, item.depth, item.groupKind])).toEqual([
      [`group:${GAD}`, 0, 'DEPARTMENT'],
      [`agent:${GAD}`, 1, null],
      [`group:${BM}`, 1, 'BRANCH'],
      [`agent:${BM}`, 2, null],
      [`group:${UM}`, 2, 'DEPARTMENT'],
      [`agent:${UM}`, 3, null],
      [`agent:${FC}`, 3, null],
      [`agent:${PEER}`, 2, null],
      // Decided 29/11/2026: Admin sells too, as FC right under the director
      ['agent:00100011', 1, null],
      ['unassigned', 0, null],
    ]);
    expect(row(rows, `agent:${FC}`)).toEqual({
      total: 2,
      contacted: 1,
      timed: 1,
      in24h: 1,
      overdue: 1,
      highPotential: 0,
      lowPotential: 1,
      won: 0,
      dropped: 0,
      'interest:LIFE': 1,
      opportunity: 1,
    });
    expect(row(rows, `group:${UM}`).total).toBe(3);
    expect(row(rows, `group:${BM}`).total).toBe(4);
    expect(row(rows, 'unassigned').total).toBe(1);
    expect(total.total).toBe(5);
    const body = (
      await head
        .get(`${API}/reports/conversion`)
        .query({ from: TODAY, to: TODAY })
        .expect(200)
    ).body;
    expect(
      body.interests.find((item: { code: string }) => item.code === 'LIFE'),
    ).toMatchObject({ isOpportunity: true });
  });

  it('RPT-3: a FC sees their own row, a line manager their line, Marketing the whole GA', async () => {
    expect(
      (await report(fc, 'conversion')).rows.map((item) => item.key),
    ).toEqual([`agent:${FC}`]);
    expect(
      (await report(um, 'conversion')).rows.map((item) => item.key),
    ).toEqual([`group:${UM}`, `agent:${UM}`, `agent:${FC}`]);
    const all = await report(admin, 'conversion');
    expect(all.rows.at(-1)?.key).toBe('unassigned');
    expect(all.total.total).toBe(5);
  });

  it('R8: received, handed over, handed over with no contact, days held', async () => {
    await head
      .post(`${API}/leads/assign`)
      .send({ leadIds: [leadIds[0], leadIds[1]], agentCode: PEER })
      .expect(201);
    const { rows } = await report(head, 'handovers');
    expect(row(rows, `agent:${FC}`)).toEqual({
      received: 2,
      handedOver: 2,
      holdDays: 0,
      // The second lead was never contacted
      noContact: 1,
    });
    expect(row(rows, `agent:${PEER}`)).toMatchObject({ received: 3 });
  });

  it('RPT-8 + RPT-4: a period in order and not over a year long; this month by default', async () => {
    await head
      .get(`${API}/reports/conversion`)
      .query({ from: '2026-12-02', to: '2026-12-01' })
      .expect(400);
    await head
      .get(`${API}/reports/conversion`)
      .query({ from: '2024-01-01', to: '2026-12-31' })
      .expect(400);
    const { body } = await head.get(`${API}/reports/conversion`).expect(200);
    expect(body.from).toBe(`${TODAY.slice(0, 7)}-01`);
  });

  it('TEN-7: another GA counts none of GA-1', async () => {
    const { total, rows } = await report(head2, 'conversion');
    expect(total.total ?? 0).toBe(0);
    expect(rows.some((item) => item.key === `agent:${FC}`)).toBe(false);
  });
});
