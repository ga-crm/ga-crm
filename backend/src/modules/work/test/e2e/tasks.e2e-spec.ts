import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { newClientCode } from '../../../../../test/support/clients.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;

const DAY_MS = 86_400_000;
const TODAY = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const inDays = (days: number) =>
  new Date(Date.parse(`${TODAY}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
/** Noon in Vietnam on a day, so the day never shifts. */
const noon = (day: string) => new Date(`${day}T12:00:00+07:00`).toISOString();

/**
 * Section 9.3: tasks (slice 6c). "Hôm nay" and the calendar, which build on these steps, are in
 * today.e2e-spec.ts and calendar.e2e-spec.ts.
 */
describe('Tasks (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let um: Agent;
  let head2: Agent;
  const ids: Record<string, string> = {};
  /** The client's id, known once they are added. */
  let CLIENT: string;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const tasksOf = async (agent: Agent, query: Record<string, string> = {}) =>
    (await agent.get(`${API}/tasks`).query(query).expect(200)).body.items as {
      id: string;
      kind: string;
      title: string;
      source: string;
      status: string;
      canEdit: boolean;
      client: { id: string; name: string } | null;
    }[];

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, um, head2] = await Promise.all([
      as('head'),
      as('fc'),
      as('um'),
      as('head', 2),
    ]);
    await head
      .post(`${API}/leads`)
      .send({
        fullName: 'Lead Có Hẹn',
        phone: '0933000001',
        source: 'Facebook',
        consent: true,
        assignedAgentCode: FC,
      })
      .expect(201);
    // A client with a birthday this week and a premium due in three days
    CLIENT = (
      await fc
        .post(`${API}/clients`)
        .send({
          successCode: newClientCode(),
          policyNo: '920000001',
          role: 'PO',
          name: 'Khách Tuần Này',
          dob: `1990-${TODAY.slice(5)}`,
        })
        .expect(201)
    ).body.id;
    await fc
      .patch(`${API}/clients/${CLIENT}/policies/920000001`)
      .send({
        status: 'Đang hiệu lực',
        effectiveDate: '2024-06-01',
        maturityDate: '2044-06-01',
        premiumFrequency: 'Năm',
        basePremiumVnd: 12_000_000,
        premiumDueDate: inDays(3),
      })
      .expect(204);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('TASK-1: personal tasks stay with their maker; client tasks follow the client owner (NOTE-5)', async () => {
    ids.personal = (
      await head
        .post(`${API}/tasks`)
        .send({ title: 'Họp với DLVN', dueAt: noon(TODAY) })
        .expect(201)
    ).body.id;
    expect((await tasksOf(head)).map((task) => task.kind)).toEqual([
      'personal',
    ]);
    expect((await tasksOf(fc)).some((task) => task.id === ids.personal)).toBe(
      false,
    );
    await fc
      .patch(`${API}/tasks/${ids.personal}`)
      .send({ done: true })
      .expect(404);

    ids.signal = (
      await fc
        .post(`${API}/clients/${CLIENT}/tasks`)
        .send({
          title: 'Gọi chúc mừng sinh nhật',
          dueAt: noon(TODAY),
          signal: 'BIRTHDAY',
        })
        .expect(201)
    ).body.id;
    expect(
      (
        await um
          .post(`${API}/clients/${CLIENT}/tasks`)
          .send({ title: 'Quản lý', dueAt: noon(TODAY) })
          // Changed 15/12/2026: a line manager reads the clients of their line but does not work them
          .expect(403)
      ).body.error,
    ).toBe('client_not_yours');
    const mine = await tasksOf(fc);
    expect(mine.find((task) => task.id === ids.signal)).toMatchObject({
      kind: 'client',
      source: 'SIGNAL',
      canEdit: true,
      client: { id: CLIENT, name: 'Khách Tuần Này' },
    });
    expect(
      (await tasksOf(fc, { clientId: CLIENT })).map((task) => task.id),
    ).toEqual([ids.signal]);
    // LEAD-22: the automatic contact task of the lead is the FC's too
    expect(
      mine.some(
        (task) => task.kind === 'lead' && task.source === 'AUTO_ASSIGN',
      ),
    ).toBe(true);
    // Changed 27/11/2026: only the GA director sees everyone's tasks
    await um.get(`${API}/tasks`).query({ team: '1' }).expect(403);
    const team = await tasksOf(head, { team: '1' });
    expect(team.some((task) => task.id === ids.signal)).toBe(true);
  });

  it('TASK-2: done, reopened, moved and cancelled through one route, with the rights of each kind', async () => {
    const leadTask = (await tasksOf(fc)).find((task) => task.kind === 'lead')!;
    await fc
      .patch(`${API}/tasks/${leadTask.id}`)
      .send({ done: true })
      .expect(204);
    expect(
      (await tasksOf(fc, { status: 'DONE' })).map((task) => task.id),
    ).toContain(leadTask.id);
    await fc
      .patch(`${API}/tasks/${leadTask.id}`)
      .send({ done: false })
      .expect(204);
    await fc
      .patch(`${API}/tasks/${leadTask.id}`)
      .send({ dueAt: noon(inDays(-1)) })
      .expect(204);
    // Decided 15/12/2026: the FC's line manager works on the lead's tasks, not on the client's
    await um
      .patch(`${API}/tasks/${leadTask.id}`)
      .send({ dueAt: noon(inDays(-1)) })
      .expect(204);
    await um
      .patch(`${API}/tasks/${ids.signal}`)
      .send({ done: true })
      .expect(403);
    ids.cancel = (
      await fc
        .post(`${API}/tasks`)
        .send({ title: 'Việc nhầm', dueAt: noon(TODAY) })
        .expect(201)
    ).body.id;
    await fc
      .patch(`${API}/tasks/${ids.cancel}`)
      .send({ cancelled: true })
      .expect(204);
    expect(
      (await tasksOf(fc, { status: 'CANCELLED' })).map((task) => task.id),
    ).toEqual([ids.cancel]);
    await head2
      .patch(`${API}/tasks/${leadTask.id}`)
      .send({ done: true })
      .expect(404);
  });
  it("decided 13/12/2026: a reassigned lead's open tasks go to its new agent; the old one keeps nothing of it", async () => {
    const lead = (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: 'Khách Đổi Người',
          phone: '0918130013',
          source: 'Facebook',
          assignedAgentCode: FC,
        })
        .expect(201)
    ).body.id as string;
    const task = (
      await fc
        .post(`${API}/leads/${lead}/tasks`)
        .send({ title: 'Hẹn gặp tư vấn', dueAt: noon(inDays(2)) })
        .expect(201)
    ).body.id as string;
    expect((await tasksOf(fc)).map((item) => item.id)).toContain(task);

    await head
      .post(`${API}/leads/assign`)
      .send({ leadIds: [lead], agentCode: '00100003' })
      .expect(201);
    // LEAD-6: the old agent no longer sees the lead, nor its task; the new agent has it
    expect((await tasksOf(fc)).map((item) => item.id)).not.toContain(task);
    expect((await tasksOf(um)).map((item) => item.id)).toContain(task);
    await fc.get(`${API}/leads/${lead}`).expect(404);
  });
});
