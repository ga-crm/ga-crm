import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { newClientCode } from '../../../../../test/support/clients.js';
import { connection } from '../../../../../test/support/collections.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const UM = '00100003';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;
type RequestView = {
  id: string;
  kind: string;
  status: string;
  to: { code: string } | null;
  records: { id: string; name: string }[];
};

/**
 * Decided 27/11/2026: the GA director assigns customers outright and everyone else asks them; until
 * then the customers stay where they are. Decided 04/12/2026: Admin assigns outright and decides
 * every request like the director, and line managers no longer hold `leads.assign_line` by default
 * (granted again, their assignments still wait).
 */
describe('Assignments wait for the GA director (e2e)', () => {
  let app: INestApplication;
  let director: Agent;
  let admin: Agent;
  let um: Agent;
  let fc: Agent;
  let director2: Agent;
  let grants: Record<string, string[]>;
  let phones = 0;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const lead = async (by: Agent, assignedAgentCode?: string) => {
    phones += 1;
    return (
      await by
        .post(`${API}/leads`)
        .send({
          fullName: `Khách Chờ Duyệt ${phones}`,
          phone: `09140000${String(phones).padStart(2, '0')}`,
          source: 'Facebook',
          ...(assignedAgentCode && { assignedAgentCode }),
        })
        .expect(201)
    ).body.id as string;
  };
  const requests = async (agent: Agent, status?: string) =>
    (
      await agent
        .get(`${API}/assignment-requests`)
        .query(status ? { status } : {})
        .expect(200)
    ).body.items as RequestView[];
  const owner = async (id: string) =>
    (await director.get(`${API}/leads/${id}`).expect(200)).body.lead
      .assignedAgentCode as string | null;
  const grant = async (role: string, permission: string) =>
    director
      .put(`${API}/permissions`)
      .send({ grants: { ...grants, [role]: [...grants[role], permission] } })
      .expect(204);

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
    grants = (await director.get(`${API}/permissions`).expect(200)).body
      .grants as Record<string, string[]>;
  });

  afterAll(async () => {
    // The grants this file changed go back as they were
    if (grants) await director.put(`${API}/permissions`).send({ grants });
    await stopApp(app);
  });

  it('decided 04/12/2026: Admin assigns outright like the director; a line manager no longer assigns by default', async () => {
    const id = await lead(admin);
    const done = await admin
      .post(`${API}/leads/assign`)
      .send({ leadIds: [id], agentCode: FC })
      .expect(201);
    expect(done.body).toMatchObject({ assigned: 1, requested: 0 });
    expect(await owner(id)).toBe(FC);
    expect(
      (await fc.get(`${API}/leads/${id}`).expect(200)).body.lead.phone,
    ).not.toContain('***');
    expect(
      (await requests(director)).some((item) =>
        item.records.some((record) => record.id === id),
      ),
    ).toBe(false);

    expect(grants.UM).not.toContain('leads.assign_line');
    const own = await lead(director, UM);
    await um
      .post(`${API}/leads/assign`)
      .send({ leadIds: [own], agentCode: FC })
      .expect(403);
    expect(await owner(own)).toBe(UM);
  });

  it("a line manager granted leads.assign_line asks; the lead stays put until the director approves", async () => {
    await grant('UM', 'leads.assign_line');
    const id = await lead(director, UM);
    const sent = await um
      .post(`${API}/leads/assign`)
      .send({ leadIds: [id], agentCode: FC })
      .expect(201);
    expect(sent.body).toMatchObject({ assigned: 0, requested: 1 });
    expect(await owner(id)).toBe(UM);
    await fc.get(`${API}/leads/${id}`).expect(404);

    // The director and Admin are told (decided 04/12/2026) and see it; the sender sees their own
    await drainOutbox(app);
    for (const decider of [director, admin]) {
      const notices = (await decider.get(`${API}/notifications`).expect(200))
        .body.items as { type: string }[];
      expect(notices.map((item) => item.type)).toContain('ASSIGN_REQUESTED');
    }
    const waiting = (await requests(director, 'PENDING')).find(
      (item) => item.records.some((record) => record.id === id),
    )!;
    expect(waiting).toMatchObject({ kind: 'LEAD', to: { code: FC } });
    expect(
      (await requests(admin, 'PENDING')).some((item) => item.id === waiting.id),
    ).toBe(true);
    expect(
      (await requests(um)).some((item) => item.id === waiting.id),
    ).toBe(true);
    // Never a phone on this page
    expect(JSON.stringify(await requests(director))).not.toMatch(/0914\d{6}/);

    // Only the director or Admin decides: not the sender, not the agent it names
    await um
      .post(`${API}/assignment-requests/${waiting.id}/approve`)
      .expect(403);
    await fc
      .post(`${API}/assignment-requests/${waiting.id}/approve`)
      .expect(403);
    await director
      .post(`${API}/assignment-requests/${waiting.id}/approve`)
      .expect(200);
    expect(await owner(id)).toBe(FC);
    expect(
      (await fc.get(`${API}/leads/${id}`).expect(200)).body.lead.phone,
    ).not.toContain('***');
    // The sender hears the answer; deciding twice is refused, by either decider
    await drainOutbox(app);
    const told = (await um.get(`${API}/notifications`).expect(200)).body
      .items as { type: string }[];
    expect(told.map((item) => item.type)).toContain('ASSIGN_DECIDED');
    for (const decider of [director, admin]) {
      const again = await decider
        .post(`${API}/assignment-requests/${waiting.id}/approve`)
        .expect(409);
      expect(again.body.error).toBe('request_decided');
    }
  });

  it('the director assigns outright', async () => {
    const id = await lead(admin);
    const done = await director
      .post(`${API}/leads/assign`)
      .send({ leadIds: [id], agentCode: FC })
      .expect(201);
    expect(done.body).toMatchObject({ assigned: 1, requested: 0 });
    expect(await owner(id)).toBe(FC);
  });

  it('a refused or withdrawn request changes nothing; Admin decides a lead request too (decided 04/12/2026)', async () => {
    const id = await lead(director, UM);
    await um
      .post(`${API}/leads/assign`)
      .send({ leadIds: [id], agentCode: FC })
      .expect(201);
    const [first] = (await requests(um, 'PENDING')).filter((item) =>
      item.records.some((record) => record.id === id),
    );
    await admin
      .post(`${API}/assignment-requests/${first.id}/reject`)
      .send({ note: 'Để kho chia sau' })
      .expect(204);
    expect(await owner(id)).toBe(UM);
    expect(
      (await requests(um)).find((item) => item.id === first.id)?.status,
    ).toBe('REJECTED');

    await um
      .post(`${API}/leads/assign`)
      .send({ leadIds: [id], agentCode: FC })
      .expect(201);
    const [second] = (await requests(um, 'PENDING')).filter((item) =>
      item.records.some((record) => record.id === id),
    );
    // Only its sender withdraws it
    await fc.post(`${API}/assignment-requests/${second.id}/cancel`).expect(404);
    await um
      .post(`${API}/assignment-requests/${second.id}/cancel`)
      .expect(204);
    expect(await owner(id)).toBe(UM);
  });

  it("a line manager's assignment of a lead of their line waits too (15/12/2026); they cannot move a lead they do not see", async () => {
    const own = await lead(director, UM);
    const sent = await um
      .post(`${API}/leads/assign`)
      .send({ leadIds: [own], agentCode: FC })
      .expect(201);
    expect(sent.body).toMatchObject({ assigned: 0, requested: 1 });
    expect(await owner(own)).toBe(UM);

    // Decided 15/12/2026: the FC's lead is in the UM's line, so they may ask to move it
    const theirs = await lead(director, FC);
    const asked = await um
      .post(`${API}/leads/assign`)
      .send({ leadIds: [theirs], agentCode: UM })
      .expect(201);
    expect(asked.body).toMatchObject({ assigned: 0, requested: 1 });
    expect(await owner(theirs)).toBe(FC);
    // A lead of the director, above the UM, is out of their sight
    const above = await lead(director, '00100001');
    await um
      .post(`${API}/leads/assign`)
      .send({ leadIds: [above], agentCode: UM })
      .expect(404);
    expect(await owner(above)).toBe('00100001');
  });

  it('clients follow the same rule: Admin assigns outright (decided 04/12/2026), someone granted clients.assign asks', async () => {
    const clientOf = async (by: Agent, policyNo: string) =>
      (
        await by
          .post(`${API}/clients`)
          .send({ successCode: newClientCode(), policyNo, role: 'PO', name: 'Khách Hợp Đồng Duyệt' })
          .expect(201)
      ).body.id as string;
    const stored = async (clientId: string) =>
      (await connection
        .collection('clients')
        .findOne({ _id: clientId as never }))?.ownerAgentCodes as string[];

    // A client of the UM: Admin hands it to the FC outright
    const clientId = await clientOf(um, '970000001');
    const done = await admin
      .post(`${API}/clients/assign`)
      .send({ clientIds: [clientId], agentCode: FC })
      .expect(200);
    expect(done.body).toMatchObject({ assigned: 1, requested: 0 });
    expect(await stored(clientId)).toContain(FC);

    // The UM may not take it back; once granted clients.assign, they ask the director
    await um
      .post(`${API}/clients/assign`)
      .send({ clientIds: [clientId], agentCode: UM })
      .expect(403);
    await grant('UM', 'clients.assign');
    const sent = await um
      .post(`${API}/clients/assign`)
      .send({ clientIds: [clientId], agentCode: UM })
      .expect(200);
    expect(sent.body).toMatchObject({ assigned: 0, requested: 1 });
    expect(await stored(clientId)).toContain(FC);

    const [waiting] = (await requests(director, 'PENDING')).filter(
      (item) =>
        item.kind === 'CLIENT' &&
        item.records.some((record) => record.id === clientId),
    );
    expect(waiting).toMatchObject({ to: { code: UM } });
    await director
      .post(`${API}/assignment-requests/${waiting.id}/approve`)
      .expect(200);
    expect(await stored(clientId)).not.toContain(FC);
    await director.put(`${API}/permissions`).send({ grants }).expect(204);
  });

  it('decided 29/11/2026: a request for a supporter is answered by the director or Admin picking someone', async () => {
    const id = await lead(director, UM);
    const fcId = (await connection
      .collection('users')
      .findOne({ email: demoEmail(1, 'fc') }))!._id as string;
    const requestId = (
      await um
        .post(`${API}/leads/${id}/support-requests`)
        .send({ reason: 'Cần người đi gặp cùng' })
        .expect(201)
    ).body.requestId as string;
    // Admin sees it beside their own; the reason travels with it
    const seen = (await requests(admin, 'PENDING')).find(
      (item) => item.id === requestId,
    ) as RequestView & { reason: string };
    expect(seen).toMatchObject({
      kind: 'SUPPORT',
      reason: 'Cần người đi gặp cùng',
      records: [expect.objectContaining({ id })],
    });
    // Approving names who supports; nobody else decides it
    await fc
      .post(`${API}/assignment-requests/${requestId}/approve`)
      .send({ userId: fcId })
      .expect(403);
    await admin
      .post(`${API}/assignment-requests/${requestId}/approve`)
      .send({})
      .expect(400);
    await admin
      .post(`${API}/assignment-requests/${requestId}/approve`)
      .send({ userId: 'abc' })
      .expect(400);
    await admin
      .post(`${API}/assignment-requests/${requestId}/approve`)
      .send({ userId: fcId })
      .expect(200);
    expect(
      (await fc.get(`${API}/leads/${id}`).expect(200)).body.supporting,
    ).toBe(true);
    expect(
      (await requests(um)).find((item) => item.id === requestId)?.status,
    ).toBe('APPROVED');

    // Refused: nobody is added
    const other = await lead(director, UM);
    const refused = (
      await um.post(`${API}/leads/${other}/support-requests`).send({}).expect(201)
    ).body.requestId as string;
    await admin
      .post(`${API}/assignment-requests/${refused}/reject`)
      .send({ note: 'Tự xử lý được' })
      .expect(204);
    await fc.get(`${API}/leads/${other}`).expect(404);
  });

  it('TEN-7: another GA sees none of the requests and cannot decide them', async () => {
    const [any] = await requests(director);
    expect(await requests(director2)).toEqual([]);
    await director2
      .post(`${API}/assignment-requests/${any.id}/reject`)
      .send({})
      .expect(404);
  });
});
