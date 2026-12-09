import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;

/** Decided 10/12/2026 (owner): "Đã chốt" turns a lead into a client in one step. */
describe('Lead converted to a client (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let head2: Agent;
  let phone = 937200000;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const newLead = async (name: string) =>
    (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: name,
          phone: `0${++phone}`,
          source: 'Facebook',
          consent: true,
          assignedAgentCode: FC,
        })
        .expect(201)
    ).body.id as string;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, head2] = await Promise.all([as('head'), as('fc'), as('head', 2)]);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('marks the lead won, adds the client on the policy for the lead’s agent and links them', async () => {
    const leadId = await newLead('Khách Chốt Một');
    const { clientId } = (
      await fc
        .post(`${API}/leads/${leadId}/convert`)
        .send({
          policyNo: '700000001',
          role: 'PO',
          successCode: '7000000001',
          name: 'Khách Chốt Một',
          phone: `0${phone}`,
        })
        .expect(201)
    ).body;
    const detail = (await fc.get(`${API}/leads/${leadId}`).expect(200)).body;
    expect(detail.lead).toMatchObject({
      careStatus: 'WON',
      stage: 'SUBMITTED',
      policyNo: '700000001',
    });
    expect(detail.link).toMatchObject({ clientId, clientName: 'Khách Chốt Một' });
    // CUS-4: the FC sees and owns the new client
    const client = (await fc.get(`${API}/clients/${clientId}`).expect(200)).body;
    expect(client.client ?? client).toMatchObject({ successCode: '7000000001' });
    // Converting it again is refused
    const again = await fc
      .post(`${API}/leads/${leadId}/convert`)
      .send({ policyNo: '700000002', role: 'PO', successCode: '7000000002', name: 'Khách Chốt Một' })
      .expect(409);
    expect(again.body.error).toBe('lead_already_client');
  });

  it('keeps nothing when the client cannot be added: the lead stays as it was', async () => {
    const leadId = await newLead('Khách Chốt Hai');
    // MAN-2: the policy holder needs a client code
    const res = await fc
      .post(`${API}/leads/${leadId}/convert`)
      .send({ policyNo: '700000003', role: 'PO', name: 'Khách Chốt Hai' })
      .expect(400);
    expect(res.body.error).toBe('invalid_client_code');
    const detail = (await fc.get(`${API}/leads/${leadId}`).expect(200)).body;
    expect(detail.lead).toMatchObject({ careStatus: null, policyNo: null });
    expect(detail.link).toBeNull();
    // A client code another client of the GA has
    const taken = await fc
      .post(`${API}/leads/${leadId}/convert`)
      .send({ policyNo: '700000004', role: 'PO', successCode: '7000000001', name: 'Khách Chốt Hai' })
      .expect(409);
    expect(taken.body.error).toBe('client_code_exists');
    expect((await fc.get(`${API}/leads/${leadId}`).expect(200)).body.lead.careStatus).toBeNull();
  });

  it('TEN-7: another GA cannot convert GA-1’s lead', async () => {
    const leadId = await newLead('Khách Chốt Ba');
    await head2
      .post(`${API}/leads/${leadId}/convert`)
      .send({ policyNo: '700000005', role: 'PO', successCode: '7000000005', name: 'Khách Chốt Ba' })
      .expect(404);
  });
});
