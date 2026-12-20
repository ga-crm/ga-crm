import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { newClientCode } from '../../../../../test/support/clients.js';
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
    [head, fc, head2] = await Promise.all([
      as('head'),
      as('fc'),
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

  it('R7: clients with each signal by owner, and contacts and notes on clients in the period', async () => {
    const clientId = (
      await fc
        .post(`${API}/clients`)
        .send({
          successCode: newClientCode(),
          policyNo: '910000001',
          role: 'PO',
          name: 'Khách Sinh Nhật',
          dob: `1990-${TODAY.slice(5, 7)}-01`,
        })
        .expect(201)
    ).body.id as string;
    await fc
      .post(`${API}/clients/${clientId}/notes`)
      .send({ body: 'Chúc mừng sinh nhật' })
      .expect(201);
    for (let time = 0; time < 2; time++)
      await fc
        .post(`${API}/clients/${clientId}/activities`)
        .send({ type: 'CALL', note: 'Gọi hỏi thăm' })
        .expect(201);
    const { rows } = await report(fc, 'care');
    expect(row(rows, `agent:${FC}`)).toEqual({
      clients: 1,
      birthday: 1,
      notes: 1,
      contacts: 2,
      clientsContacted: 1,
    });
    await head2.get(`${API}/reports/care`).expect(200);
    expect(row((await report(head2, 'care')).rows, `agent:${FC}`)).toEqual({});
  });
});
