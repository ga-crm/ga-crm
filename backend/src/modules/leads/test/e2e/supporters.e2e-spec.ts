import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const UM = '00100003';
const PHONE = '0912000111';
const MASKED = '**********';
type Agent = ReturnType<typeof request.agent>;

/**
 * Decided 26/11/2026: "Người hỗ trợ". A supporter sees a lead outside their reach, every field but
 * the phone, which the API masks wherever the lead is returned (PDP-3); they comment but never
 * change the lead. Decided 29/11/2026: only the GA director and Admin add or remove supporters;
 * whoever works the lead asks them for one, and a supporter asks the director to leave.
 */
describe('Lead supporters (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let marketing: Agent;
  let um: Agent;
  let fc: Agent;
  let head2: Agent;
  let leadId: string;
  let fcId: string;
  let umId: string;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const userId = async (key: string, ga = 1) =>
    (await connection
      .collection('users')
      .findOne({ email: demoEmail(ga, key) }))!._id as string;
  const supporters = (agent: Agent) => `${API}/leads/${leadId}/supporters`;
  const add = (agent: Agent, id: string) =>
    agent.post(supporters(agent)).send({ userId: id });

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, marketing, um, fc, head2] = await Promise.all([
      as('head'),
      as('admin'),
      as('um'),
      as('fc'),
      as('head', 2),
    ]);
    [fcId, umId] = await Promise.all([userId('fc'), userId('um')]);
    // The line manager's own lead: the FC below them does not see it (LEAD-6)
    leadId = (
      await marketing
        .post(`${API}/leads`)
        .send({
          fullName: 'Khách Cần Hỗ Trợ',
          phone: PHONE,
          email: 'khach@example.com',
          source: 'Facebook',
          consent: true,
          assignedAgentCode: UM,
        })
        .expect(201)
    ).body.id as string;
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('only the GA director and Admin add supporters; the assignee asks for one, and is never one', async () => {
    await fc.get(`${API}/leads/${leadId}`).expect(404);
    // Someone who does not see the lead, another GA, and input that names nobody
    await add(fc, fcId).expect(404);
    await add(head2, fcId).expect(404);
    await add(head, umId).expect(400);
    await add(head, '00000000-0000-7000-8000-000000000000').expect(400);
    await add(head, 'abc').expect(400);
    // The assignee works the lead but does not pick its supporters
    await add(um, fcId).expect(403);
    await um.get(`${supporters(um)}/candidates`).expect(403);
    expect(
      (await um.get(`${API}/leads/${leadId}`).expect(200)).body,
    ).toMatchObject({ canSupport: false, canRequestSupport: true, supportRequest: null });

    // They ask instead; asking twice returns the same request
    const asked = (
      await um
        .post(`${API}/leads/${leadId}/support-requests`)
        .send({ reason: 'Khách hỏi sâu về sản phẩm đầu tư' })
        .expect(201)
    ).body.requestId as string;
    expect(
      (
        await um
          .post(`${API}/leads/${leadId}/support-requests`)
          .send({})
          .expect(201)
      ).body.requestId,
    ).toBe(asked);
    expect(
      (await um.get(`${API}/leads/${leadId}`).expect(200)).body.supportRequest,
    ).toEqual({ id: asked, mine: true });
    await fc
      .post(`${API}/leads/${leadId}/support-requests`)
      .send({})
      .expect(404);
    await um
      .post(`${API}/leads/${leadId}/support-requests`)
      .send({ reason: 'x'.repeat(501) })
      .expect(400);
    await drainOutbox(app);
    // Both the director and Admin are told
    for (const agent of [head, marketing]) {
      const told = (await agent.get(`${API}/notifications`).expect(200)).body
        .items as { type: string; data: { leadId?: string } }[];
      expect(told).toContainEqual(
        expect.objectContaining({
          type: 'ASSIGN_REQUESTED',
          data: expect.objectContaining({ leadId }),
        }),
      );
    }

    const candidates = (
      await head.get(`${supporters(head)}/candidates`).query({ q: 'Tư vấn' })
    ).body.items as { id: string }[];
    expect(candidates.map((item) => item.id)).toContain(fcId);
    expect(candidates.map((item) => item.id)).not.toContain(umId);

    await add(head, fcId).expect(204);
    // Adding answered the request
    expect(
      (await um.get(`${API}/leads/${leadId}`).expect(200)).body.supportRequest,
    ).toBeNull();
    await drainOutbox(app);
    const answered = (await um.get(`${API}/notifications`).expect(200)).body
      .items as { type: string; data: { status?: string } }[];
    expect(answered).toContainEqual(
      expect.objectContaining({
        type: 'ASSIGN_DECIDED',
        data: expect.objectContaining({ status: 'APPROVED', kind: 'SUPPORT' }),
      }),
    );
    // Twice changes nothing
    await add(head, fcId).expect(204);
    expect(
      await connection
        .collection('leadHistory')
        .countDocuments({ leadId, field: 'supporterAdded' }),
    ).toBe(1);
    expect(
      await connection.collection('auditEvents').countDocuments({
        entity: 'lead_supporter',
        action: 'CREATE',
        entityId: leadId,
      }),
    ).toBe(1);
    await drainOutbox(app);
    // The supporter is told
    const notices = (await fc.get(`${API}/notifications`).expect(200)).body
      .items as { type: string; link: string }[];
    expect(notices).toContainEqual(
      expect.objectContaining({
        type: 'LEAD_SUPPORT',
        link: `/leads/${leadId}`,
      }),
    );
  });

  it('PDP-3: a supporter sees every field but the contact data (phone, email, address), wherever the lead is returned', async () => {
    // The assignee and a lead manager see the number
    expect(
      (await um.get(`${API}/leads/${leadId}`).expect(200)).body.lead.phone,
    ).toBe(PHONE);

    const detail = (await fc.get(`${API}/leads/${leadId}`).expect(200)).body;
    expect(detail.lead).toMatchObject({
      fullName: 'Khách Cần Hỗ Trợ',
      phone: MASKED,
      // Decided 04/12/2026: the email is contact data like the phone
      email: MASKED,
      assignedAgentCode: UM,
    });
    expect(detail).toMatchObject({
      supporting: true,
      canWork: false,
      // Notes and tasks are shared with the assignee
      canContribute: true,
      canSupport: false,
      canRequestSupport: false,
      canAssign: false,
      canManage: false,
    });
    expect(detail.supporters).toEqual([
      expect.objectContaining({ userId: fcId, agentCode: '00100004' }),
    ]);
    expect(JSON.stringify(detail)).not.toContain(PHONE);

    // The list and the board: there, masked, and not found by its number
    const list = (await fc.get(`${API}/leads`).expect(200)).body.items as {
      id: string;
      phone: string;
      supporting: boolean;
    }[];
    expect(list.find((item) => item.id === leadId)).toMatchObject({
      phone: MASKED,
      supporting: true,
    });
    expect(JSON.stringify(list)).not.toContain(PHONE);
    // Decided 29/11/2026: the supporter finds it under "Đang hỗ trợ", not among their own leads
    const supported = (
      await fc.get(`${API}/leads`).query({ supporting: '1' }).expect(200)
    ).body.items as { id: string }[];
    expect(supported.map((item) => item.id)).toEqual([leadId]);
    expect(
      (
        (await fc.get(`${API}/leads`).query({ mine: '1' }).expect(200)).body
          .items as { id: string }[]
      ).some((item) => item.id === leadId),
    ).toBe(false);
    expect(
      (await fc.get(`${API}/leads/counts`).expect(200)).body,
    ).toMatchObject({ supporting: 1 });
    expect(
      (await um.get(`${API}/leads`).query({ supporting: '1' }).expect(200)).body
        .items,
    ).toEqual([]);
    expect(
      (await fc.get(`${API}/leads`).query({ q: PHONE }).expect(200)).body.items,
    ).toEqual([]);
    const board = (await fc.get(`${API}/leads/board`).expect(200)).body;
    expect(JSON.stringify(board)).toContain(MASKED);
    expect(JSON.stringify(board)).not.toContain(PHONE);

    // A change of number reaches the supporter masked, in the lead and in its history
    await um
      .patch(`${API}/leads/${leadId}`)
      .send({ phone: '0912000222' })
      .expect(200);
    const after = (await fc.get(`${API}/leads/${leadId}`).expect(200)).body;
    expect(after.lead.phone).toBe('**********');
    expect(
      after.history.find((item: { field: string }) => item.field === 'phone'),
    ).toMatchObject({ oldValue: MASKED, newValue: '**********' });
    expect(JSON.stringify(after)).not.toMatch(/0912000111|0912000222/);
  });

  it('the assignee stays, and the supporter works beside them: tasks and comments, never the lead itself', async () => {
    // Adding a supporter replaced nobody: the assignee still works the lead
    const mine = (await um.get(`${API}/leads/${leadId}`).expect(200)).body;
    expect(mine.lead.assignedAgentCode).toBe(UM);
    expect(mine).toMatchObject({
      canWork: true,
      canContribute: true,
      canNote: true,
      seesNotes: true,
    });

    // Decided 29/11/2026: a plain note is the assignee's own. Changed 17/12/2026 (owner): the
    // supporter reads the care log and writes care entries in it (care.e2e-spec.ts)
    await fc
      .post(`${API}/leads/${leadId}/notes`)
      .send({ body: 'Gợi ý: hỏi thêm về nhu cầu học vấn của con.' })
      .expect(403);
    await um
      .post(`${API}/leads/${leadId}/notes`)
      .send({ body: 'Khách hẹn gọi lại cuối tuần.' })
      .expect(201);
    const supporting = (await fc.get(`${API}/leads/${leadId}`).expect(200)).body;
    expect(supporting).toMatchObject({ canNote: false, seesNotes: true });
    expect(JSON.stringify(supporting.interactions)).toContain('Khách hẹn gọi lại');
    for (const reader of [head, marketing]) {
      const seen = (await reader.get(`${API}/leads/${leadId}`).expect(200)).body;
      expect(seen).toMatchObject({ canNote: false, seesNotes: true });
      expect(JSON.stringify(seen.interactions)).toContain('Khách hẹn gọi lại');
    }
    await head
      .post(`${API}/leads/${leadId}/notes`)
      .send({ body: 'Giám đốc ghi' })
      .expect(403);

    // The supporter (a mentor) shares the lead's tasks
    const taskId = (
      await fc
        .post(`${API}/leads/${leadId}/tasks`)
        .send({
          title: 'Chuẩn bị bảng minh họa',
          dueAt: new Date(Date.now() + 86_400_000),
        })
        .expect(201)
    ).body.id as string;
    // It is the lead's task, in the assignee's name, and either of them ticks it
    const tasks = (await um.get(`${API}/leads/${leadId}`).expect(200)).body
      .tasks as { id: string; agentCode: string }[];
    expect(tasks.find((task) => task.id === taskId)).toMatchObject({
      agentCode: UM,
    });
    await fc
      .patch(`${API}/leads/${leadId}/tasks/${taskId}`)
      .send({ done: true })
      .expect(200);
    await fc
      .post(`${API}/leads/${leadId}/comments`)
      .send({ body: 'Tôi đã chuẩn bị bảng minh họa.' })
      .expect(201);

    // LEAD-7: the lead's fields, its status and the record of contacts stay with the assignee
    await fc
      .patch(`${API}/leads/${leadId}`)
      .send({ fullName: 'Tên Khác' })
      .expect(403);
    await fc
      .patch(`${API}/leads/${leadId}`)
      .send({ careStatus: 'LOW_POTENTIAL' })
      .expect(403);
    await fc
      .post(`${API}/leads/${leadId}/activities`)
      .send({ type: 'CALL', note: 'Đã gọi' })
      .expect(403);
    await add(fc, umId).expect(403);
    await fc.get(`${supporters(fc)}/candidates`).expect(403);
    // Nothing they did revealed the number
    expect(
      JSON.stringify((await fc.get(`${API}/leads/${leadId}`).expect(200)).body),
    ).not.toMatch(/0912000111|0912000222/);
  });

  it('a supporter asks the director or Admin to leave and keeps supporting until approved; the director and Admin remove one at once', async () => {
    // Admin adds and removes too
    const adminId = await userId('admin');
    const headId = await userId('head');
    await add(marketing, headId).expect(204);
    expect(
      (await marketing.delete(`${supporters(marketing)}/${headId}`).expect(200))
        .body,
    ).toEqual({ requested: false, requestId: null });
    await marketing.delete(`${supporters(marketing)}/${headId}`).expect(404);

    // Another GA, and a supporter removing someone else
    await head2.delete(`${supporters(head2)}/${fcId}`).expect(404);
    await add(head, adminId).expect(204);
    await fc.delete(`${supporters(fc)}/${adminId}`).expect(403);

    // Leaving is a request: nothing changes yet, and asking twice returns the same one
    const asked = (
      await fc.delete(`${supporters(fc)}/${fcId}`).expect(200)
    ).body as { requested: boolean; requestId: string };
    expect(asked.requested).toBe(true);
    expect(
      (await fc.delete(`${supporters(fc)}/${fcId}`).expect(200)).body.requestId,
    ).toBe(asked.requestId);
    expect(
      (await fc.get(`${API}/leads/${leadId}`).expect(200)).body,
    ).toMatchObject({ supporting: true, leaveRequestId: asked.requestId });
    // Neither the supporter nor the lead's agent decides it; since 04/12/2026 Admin decides it
    // as the director does, and once decided it is closed for both
    for (const agent of [fc, um])
      await agent
        .post(`${API}/assignment-requests/${asked.requestId}/approve`)
        .send({})
        .expect(403);
    await marketing
      .post(`${API}/assignment-requests/${asked.requestId}/approve`)
      .send({})
      .expect(200);
    expect(
      (
        await head
          .post(`${API}/assignment-requests/${asked.requestId}/approve`)
          .send({})
          .expect(409)
      ).body.error,
    ).toBe('request_decided');
    await fc.get(`${API}/leads/${leadId}`).expect(404);
    expect(
      (
        (await fc.get(`${API}/leads`).expect(200)).body.items as {
          id: string;
        }[]
      ).some((item) => item.id === leadId),
    ).toBe(false);
    expect(
      await connection
        .collection('auditEvents')
        .countDocuments({ entity: 'lead_supporter', action: 'DELETE' }),
    ).toBe(2);
  });
});
