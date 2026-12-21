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
// Decided 21/12/2026 (owner): the agent picks the policy's status, one of two
const WAITING = { status: 'Chờ phát hành' };
const IN_FORCE = { status: 'Đang hiệu lực' };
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
          policyNo: '700000001', applicationNo: 'HS700000001',
          role: 'PO',
          successCode: '7000000001',
          name: 'Khách Chốt Một',
          phone: `0${phone}`,
          policy: WAITING,
        })
        .expect(201)
    ).body;
    const detail = (await fc.get(`${API}/leads/${leadId}`).expect(200)).body;
    expect(detail.lead).toMatchObject({
      careStatus: 'WON',
      stage: 'SUBMITTED',
      policyNo: '700000001', applicationNo: 'HS700000001',
    });
    expect(detail.link).toMatchObject({ clientId, clientName: 'Khách Chốt Một' });
    // CUS-4: the FC sees and owns the new client
    const client = (await fc.get(`${API}/clients/${clientId}`).expect(200)).body;
    expect(client.client ?? client).toMatchObject({ successCode: '7000000001' });
    // Converting it again is refused
    const again = await fc
      .post(`${API}/leads/${leadId}/convert`)
      .send({ policyNo: '700000002', applicationNo: 'HS700000002', role: 'PO', successCode: '7000000002', name: 'Khách Chốt Một', policy: WAITING })
      .expect(409);
    expect(again.body.error).toBe('lead_already_client');
  });

  it('keeps nothing when the client cannot be added: the lead stays as it was', async () => {
    const leadId = await newLead('Khách Chốt Hai');
    // MAN-2: the policy holder needs a client code
    const res = await fc
      .post(`${API}/leads/${leadId}/convert`)
      .send({ policyNo: '700000003', applicationNo: 'HS700000003', role: 'PO', name: 'Khách Chốt Hai', policy: WAITING })
      .expect(400);
    expect(res.body.error).toBe('invalid_client_code');
    const detail = (await fc.get(`${API}/leads/${leadId}`).expect(200)).body;
    expect(detail.lead).toMatchObject({ careStatus: null, policyNo: null });
    expect(detail.link).toBeNull();
    // A client code another client of the GA has
    const taken = await fc
      .post(`${API}/leads/${leadId}/convert`)
      .send({ policyNo: '700000004', applicationNo: 'HS700000004', role: 'PO', successCode: '7000000001', name: 'Khách Chốt Hai', policy: WAITING })
      .expect(409);
    expect(taken.body.error).toBe('client_code_exists');
    expect((await fc.get(`${API}/leads/${leadId}`).expect(200)).body.lead.careStatus).toBeNull();
  });

  it('decided 21/12/2026: the policy status is one of two, picked by the agent', async () => {
    const leadId = await newLead('Khách Chốt Bốn');
    const body = { policyNo: '700000006', applicationNo: 'HS700000006', role: 'PO', successCode: '7000000006', name: 'Khách Chốt Bốn' };
    for (const policy of [undefined, { status: 'Đã phát hành' }, { status: 'Đang thẩm định' }]) {
      const res = await fc.post(`${API}/leads/${leadId}/convert`).send({ ...body, policy }).expect(400);
      expect(res.body.error).toBe('invalid_input');
    }
    expect((await fc.get(`${API}/leads/${leadId}`).expect(200)).body.lead.careStatus).toBeNull();
  });

  it('decided 21/12/2026: a policy in force means the contract is issued, so the lead moves to ISSUED', async () => {
    const leadId = await newLead('Khách Chốt Năm');
    const { clientId } = (
      await fc
        .post(`${API}/leads/${leadId}/convert`)
        .send({ policyNo: '700000007', applicationNo: 'HS700000007', role: 'PO', successCode: '7000000007', name: 'Khách Chốt Năm', policy: IN_FORCE })
        .expect(201)
    ).body;
    const detail = (await fc.get(`${API}/leads/${leadId}`).expect(200)).body;
    expect(detail.lead).toMatchObject({ careStatus: 'WON', stage: 'ISSUED', policyNo: '700000007' });
    // The history names the move; the client counts one policy in force and none lapsed
    const rows = detail.history as { field: string; newValue: string }[];
    expect(rows.some((row) => row.field === 'stage' && row.newValue === 'ISSUED')).toBe(true);
    const lapsed = (await fc.get(`${API}/clients?signal=lapsed&pageSize=50`).expect(200)).body;
    expect(lapsed.items.map((item: { id: string }) => item.id)).not.toContain(clientId);
  });

  it('CUS-10 (decided 21/12/2026): a policy waiting to be issued is not lapsed', async () => {
    const leadId = await newLead('Khách Chốt Sáu');
    const { clientId } = (
      await fc
        .post(`${API}/leads/${leadId}/convert`)
        .send({ policyNo: '700000008', applicationNo: 'HS700000008', role: 'PO', successCode: '7000000008', name: 'Khách Chốt Sáu', policy: WAITING })
        .expect(201)
    ).body;
    expect((await fc.get(`${API}/leads/${leadId}`).expect(200)).body.lead.stage).toBe('SUBMITTED');
    const lapsed = (await fc.get(`${API}/clients?signal=lapsed&pageSize=50`).expect(200)).body;
    expect(lapsed.items.map((item: { id: string }) => item.id)).not.toContain(clientId);
    const contracts = (await fc.get(`${API}/clients/contracts?signal=lapsed&pageSize=50`).expect(200)).body;
    expect(contracts.items.map((item: { holderClientId: string }) => item.holderClientId)).not.toContain(clientId);
    const insights = (await fc.get(`${API}/clients/${clientId}`).expect(200)).body;
    expect(JSON.stringify(insights)).not.toContain('NOT_ACTIVE');
  });

  it('decided 22/12/2026: winning a lead needs its application number, kept on the lead', async () => {
    const leadId = await newLead('Khách Chốt Bảy');
    const body = { policyNo: '700000009', role: 'PO', successCode: '7000000009', name: 'Khách Chốt Bảy', policy: WAITING };
    for (const applicationNo of [undefined, '', 'HS1'])
      expect((await fc.post(`${API}/leads/${leadId}/convert`).send({ ...body, applicationNo }).expect(400)).body.error).toBe('invalid_input');
    expect((await fc.get(`${API}/leads/${leadId}`).expect(200)).body.lead.careStatus).toBeNull();
    await fc.post(`${API}/leads/${leadId}/convert`).send({ ...body, applicationNo: ' HS0009 ' }).expect(201);
    expect((await fc.get(`${API}/leads/${leadId}`).expect(200)).body.lead).toMatchObject({ careStatus: 'WON', applicationNo: 'HS0009' });
  });

  it('TEN-7: another GA cannot convert GA-1’s lead', async () => {
    const leadId = await newLead('Khách Chốt Ba');
    await head2
      .post(`${API}/leads/${leadId}/convert`)
      .send({ policyNo: '700000005', applicationNo: 'HS700000005', role: 'PO', successCode: '7000000005', name: 'Khách Chốt Ba', policy: WAITING })
      .expect(404);
  });
});
