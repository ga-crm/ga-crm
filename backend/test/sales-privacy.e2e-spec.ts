import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from './support/app.js';
import { newClientCode } from './support/clients.js';
import { demoEmail, seedDemoData } from './support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const LEAD_PHONE = '0912000444';
const LEAD_MASKED = '**********';
const CLIENT_PHONE = '0912000555';
type Agent = ReturnType<typeof request.agent>;

/**
 * Decided 27/11/2026: every role is a sales person; a line manager sees only their own customers,
 * not those of their line. PDP-3, changed 03/12/2026: a customer's phone (lead or client) is only
 * for whoever looks after the customer; Admin sees every customer without it. PDP-3 (changed
 * 09/12/2026): the GA director sees every customer's contact data.
 */
describe('Customers stay with whoever looks after them (e2e)', () => {
  let app: INestApplication;
  let director: Agent;
  let admin: Agent;
  let um: Agent;
  let fc: Agent;
  let director2: Agent;
  let leadId: string;
  let clientId: string;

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
    [director, admin, um, fc, director2] = await Promise.all([
      as('head'),
      as('admin'),
      as('um'),
      as('fc'),
      as('head', 2),
    ]);
    leadId = (
      await admin
        .post(`${API}/leads`)
        .send({
          fullName: 'Khách Riêng Của FC',
          phone: LEAD_PHONE,
          source: 'Facebook',
          assignedAgentCode: FC,
        })
        .expect(201)
    ).body.id as string;
    clientId = (
      await fc
        .post(`${API}/clients`)
        .send({
          successCode: newClientCode(),
          policyNo: '960000001',
          role: 'PO',
          name: 'Khách Hợp Đồng Của FC',
          phone: CLIENT_PHONE,
        })
        .expect(201)
    ).body.id as string;
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('PDP-3 (changed 15/12/2026): a lead: its agent, their line manager and the director see the phone; Admin sees the rest masked', async () => {
    expect(
      (await fc.get(`${API}/leads/${leadId}`).expect(200)).body.lead.phone,
    ).toBe(LEAD_PHONE);
    expect(
      (await director.get(`${API}/leads/${leadId}`).expect(200)).body.lead
        .phone,
    ).toBe(LEAD_PHONE);

    const seen = (await admin.get(`${API}/leads/${leadId}`).expect(200)).body;
    expect(seen.lead).toMatchObject({
      fullName: 'Khách Riêng Của FC',
      phone: LEAD_MASKED,
    });
    expect(JSON.stringify(seen)).not.toContain(LEAD_PHONE);
    // A number Admin only sees masked does not find the lead
    expect(
      (await admin.get(`${API}/leads`).query({ q: LEAD_PHONE }).expect(200))
        .body.items,
    ).toEqual([]);
    // The director finds any lead by number (09/12/2026); the agent finds their own
    expect(
      (
        (
          await director
            .get(`${API}/leads`)
            .query({ q: LEAD_PHONE })
            .expect(200)
        ).body as { items: { id: string }[] }
      ).items.map((item) => item.id),
    ).toContain(leadId);
    expect(
      (
        (await fc.get(`${API}/leads`).query({ q: LEAD_PHONE }))
          .body as { items: { id: string }[] }
      ).items.map((item) => item.id),
    ).toContain(leadId);

    // Decided 15/12/2026: the FC's line manager sees the lead with its number: in the list, on
    // the board, by id and by its number
    expect(
      (await um.get(`${API}/leads/${leadId}`).expect(200)).body.lead.phone,
    ).toBe(LEAD_PHONE);
    const listed = (await um.get(`${API}/leads`).expect(200)).body.items as {
      id: string;
      phone: string;
    }[];
    expect(listed.find((item) => item.id === leadId)?.phone).toBe(LEAD_PHONE);
    expect(
      JSON.stringify((await um.get(`${API}/leads/board`).expect(200)).body),
    ).toContain('Khách Riêng Của FC');
    expect(
      (
        (await um.get(`${API}/leads`).query({ q: LEAD_PHONE }).expect(200))
          .body as { items: { id: string }[] }
      ).items.map((item) => item.id),
    ).toContain(leadId);
  });

  it('PDP-3 (changed 15/12/2026): a client: its agent, the director, Admin and the line manager see the phone', async () => {
    expect(
      (await fc.get(`${API}/clients/${clientId}`).expect(200)).body.client
        .phone,
    ).toBe(CLIENT_PHONE);
    expect(
      (await director.get(`${API}/clients/${clientId}`).expect(200)).body.client
        .phone,
    ).toBe(CLIENT_PHONE);
    expect(
      (
        (
          await director
            .get(`${API}/clients`)
            .query({ agents: 'ALL', q: CLIENT_PHONE })
            .expect(200)
        ).body as { items: { id: string }[] }
      ).items.map((item) => item.id),
    ).toContain(clientId);

    // Decided 15/12/2026 (owner): Admin, who sees every client, and the FC's line manager, who
    // reads the clients of their line, see the client's contact data and find it by its number
    for (const viewer of [admin, um]) {
      expect(
        (await viewer.get(`${API}/clients/${clientId}`).expect(200)).body
          .client,
      ).toMatchObject({ name: 'Khách Hợp Đồng Của FC', phone: CLIENT_PHONE });
      const all = (
        await viewer.get(`${API}/clients`).query({ agents: 'ALL' }).expect(200)
      ).body.items as { id: string; phone: string }[];
      expect(all.find((item) => item.id === clientId)?.phone).toBe(
        CLIENT_PHONE,
      );
      expect(
        (
          (
            await viewer
              .get(`${API}/clients`)
              .query({ agents: 'ALL', q: CLIENT_PHONE })
              .expect(200)
          ).body as { items: { id: string }[] }
        ).items.map((item) => item.id),
      ).toContain(clientId);
    }
  });

  it("PDP-3 (decided 04/12/2026, changed 09/12/2026): email, street address, their history, the bin, the link search and a phone conflict stay with the customer's agent and the director", async () => {
    // Two changes, so the history holds old and new values
    await fc
      .patch(`${API}/leads/${leadId}`)
      .send({ email: 'khach.rieng@example.com', addressLine: '12 Phố Riêng' })
      .expect(200);
    await fc
      .patch(`${API}/leads/${leadId}`)
      .send({ email: 'moi.rieng@example.com', addressLine: '34 Phố Mới' })
      .expect(200);
    const secrets = [
      'khach.rieng@example.com',
      'moi.rieng@example.com',
      '12 Phố Riêng',
      '34 Phố Mới',
    ];
    const own = (await fc.get(`${API}/leads/${leadId}`).expect(200)).body;
    expect(own.lead).toMatchObject({
      email: 'moi.rieng@example.com',
      addressLine: '34 Phố Mới',
    });
    expect(JSON.stringify(own)).toContain('khach.rieng@example.com');
    const byDirector = (
      await director.get(`${API}/leads/${leadId}`).expect(200)
    ).body;
    expect(byDirector.lead).toMatchObject({
      email: 'moi.rieng@example.com',
      addressLine: '34 Phố Mới',
    });
    expect(JSON.stringify(byDirector)).toContain('khach.rieng@example.com');
    for (const viewer of [admin]) {
      const seen = (await viewer.get(`${API}/leads/${leadId}`).expect(200))
        .body;
      expect(seen.lead).toMatchObject({
        email: LEAD_MASKED,
        addressLine: LEAD_MASKED,
      });
      for (const secret of secrets)
        expect(JSON.stringify(seen)).not.toContain(secret);
    }

    // Typing a number does not tell Admin whose lead holds it; it tells the director (LEAD-1)
    const probe = (agent: Agent) =>
      agent
        .post(`${API}/leads`)
        .send({
          fullName: 'Dò Số',
          phone: LEAD_PHONE,
          source: 'Facebook',
          assignedAgentCode: FC,
        })
        .expect(409);
    expect((await probe(admin)).body).toEqual({ error: 'phone_exists' });
    expect((await probe(director)).body).toEqual({
      error: 'phone_exists',
      leadId,
    });
    expect(
      (
        await fc
          .post(`${API}/leads`)
          .send({ fullName: 'Dò Số', phone: LEAD_PHONE, source: 'Facebook' })
          .expect(409)
      ).body,
    ).toEqual({ error: 'phone_exists', leadId });

    // Linking a lead: a number finds the clients whose phone the searcher sees: their own, or any
    // for the director and (15/12/2026) Admin
    const suggested = async (agent: Agent) =>
      (
        (
          await agent
            .get(`${API}/leads/${leadId}/link-suggestions`)
            .query({ q: CLIENT_PHONE })
            .expect(200)
        ).body as { items: { clientId: string }[] }
      ).items.map((item) => item.clientId);
    expect(await suggested(admin)).toContain(clientId);
    expect(await suggested(director)).toContain(clientId);
    expect(await suggested(fc)).toContain(clientId);

    // The bin: a deleted lead of the FC keeps its number masked for Admin, not for the director
    const binned = (
      await admin
        .post(`${API}/leads`)
        .send({
          fullName: 'Lead Bỏ Thùng Rác',
          phone: '0912000666',
          source: 'Facebook',
          assignedAgentCode: FC,
        })
        .expect(201)
    ).body.id as string;
    await director
      .delete(`${API}/leads/${binned}`)
      .send({ reason: 'Trùng', mode: 'SOFT' })
      .expect(204);
    const binOf = async (agent: Agent) =>
      (await agent.get(`${API}/leads/deleted`).expect(200)).body.items as {
        id: string;
        phone: string | null;
      }[];
    expect(
      (await binOf(director)).find((item) => item.id === binned)?.phone,
    ).toBe('0912000666');
    const adminBin = await binOf(admin);
    expect(adminBin.find((item) => item.id === binned)?.phone).toBe(
      LEAD_MASKED,
    );
    expect(JSON.stringify(adminBin)).not.toContain('0912000666');
  });

  it("only the director sees everyone's tasks, and gives a new client to another agent", async () => {
    await um.get(`${API}/tasks`).query({ team: 1 }).expect(403);
    await director.get(`${API}/tasks`).query({ team: 1 }).expect(200);

    const refused = await um
      .post(`${API}/clients`)
      .send({
        successCode: newClientCode(),
        policyNo: '960000002',
        role: 'PO',
        name: 'Khách Cho Người Khác',
        agentCode: FC,
      })
      .expect(400);
    expect(refused.body.error).toBe('agent_not_found');
    await director
      .post(`${API}/clients`)
      .send({
        successCode: newClientCode(),
        policyNo: '960000003',
        role: 'PO',
        name: 'Khách Giám Đốc Giao',
        agentCode: FC,
      })
      .expect(201);
  });

  it('TEN-7: another GA sees none of it', async () => {
    await director2.get(`${API}/leads/${leadId}`).expect(404);
    await director2.get(`${API}/clients/${clientId}`).expect(404);
  });
});
