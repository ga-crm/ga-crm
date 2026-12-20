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
  let admin: Agent;
  const leadIds: string[] = [];

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, admin] = await Promise.all([as('head'), as('fc'), as('admin')]);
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

  it('R3: the funnel by source and by campaign; campaign costs only for whoever sees every lead', async () => {
    const bySource = (
      await head
        .get(`${API}/reports/funnel`)
        .query({ from: TODAY, to: TODAY })
        .expect(200)
    ).body as {
      rows: (Row & { name: string })[];
      total: Record<string, number>;
    };
    expect(bySource.rows).toHaveLength(1);
    expect(bySource.rows[0]).toMatchObject({
      name: 'Facebook',
      values: {
        leads: 5,
        contacted: 1,
        opportunity: 1,
        won: 0,
        linked: 0,
        issued: 0,
      },
    });
    const campaign = (
      await admin
        .post(`${API}/campaigns`)
        .send({ name: 'Phễu thử', type: 'ADS', budgetVnd: 3_000_000 })
        .expect(201)
    ).body.id;
    await admin
      .post(`${API}/leads`)
      .send({
        fullName: 'Lead Chiến Dịch',
        phone: '0911000009',
        source: 'Facebook',
        consent: true,
        campaignId: campaign,
        assignedAgentCode: FC,
      })
      .expect(201);
    const byCampaign = (
      await head
        .get(`${API}/reports/funnel`)
        .query({ from: TODAY, to: TODAY, groupBy: 'campaign' })
        .expect(200)
    ).body.rows as (Row & { name: string | null })[];
    expect(
      byCampaign.find((item) => item.name === 'Phễu thử')?.values,
    ).toMatchObject({
      leads: 1,
      budgetVnd: 3_000_000,
      perLeadVnd: 3_000_000,
    });
    // Leads with no campaign are a row of their own
    expect(
      byCampaign.find((item) => item.key === 'campaign:NONE')?.values.leads,
    ).toBe(5);
    const mine = (
      await fc
        .get(`${API}/reports/funnel`)
        .query({ from: TODAY, to: TODAY, groupBy: 'campaign' })
        .expect(200)
    ).body.rows as Row[];
    expect(mine.every((item) => item.values.budgetVnd === undefined)).toBe(
      true,
    );
  });
});
