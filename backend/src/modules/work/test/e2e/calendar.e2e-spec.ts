import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { logContact } from '../../../../../test/support/contact.js';
import { newClientCode } from '../../../../../test/support/clients.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { sha256 } from '../../../../common/crypto.js';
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

/** Section 9.3: the calendar and its ICS feed (slice 6c), on the tasks that tasks.e2e-spec.ts makes. */
describe('Calendar (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let leadId: string;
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

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc] = await Promise.all([as('head'), as('fc')]);
    leadId = (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: 'Lead Có Hẹn',
          phone: '0933000001',
          source: 'Facebook',
          consent: true,
          assignedAgentCode: FC,
        })
        .expect(201)
    ).body.id;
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
    // The FC's tasks as tasks.e2e-spec.ts leaves them: a care task due today, and the lead's
    // automatic contact task (LEAD-22) moved to yesterday
    await fc
      .post(`${API}/clients/${CLIENT}/tasks`)
      .send({
        title: 'Gọi chúc mừng sinh nhật',
        dueAt: noon(TODAY),
        signal: 'BIRTHDAY',
      })
      .expect(201);
    const leadTask = (
      (await fc.get(`${API}/tasks`).expect(200)).body.items as {
        id: string;
        kind: string;
      }[]
    ).find((task) => task.kind === 'lead')!;
    await fc
      .patch(`${API}/tasks/${leadTask.id}`)
      .send({ dueAt: noon(inDays(-1)) })
      .expect(204);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('TASK-6: the calendar shows tasks and timed appointments; a private ICS feed that a new link replaces', async () => {
    await logContact(leadId);
    await fc
      .patch(`${API}/leads/${leadId}`)
      .send({ stage: 'APPOINTMENT', nextActionAt: noon(inDays(2)) })
      .expect(200);
    const { body } = await fc
      .get(`${API}/calendar`)
      .query({ from: inDays(-3), to: inDays(10) })
      .expect(200);
    expect(body.appointments).toEqual([
      expect.objectContaining({ leadId, fullName: 'Lead Có Hẹn' }),
    ]);
    expect(body.tasks.length).toBeGreaterThanOrEqual(2);
    await fc
      .get(`${API}/calendar`)
      .query({ from: inDays(0), to: inDays(90) })
      .expect(400);

    const first = (await fc.post(`${API}/calendar/token`).expect(201)).body
      .url as string;
    const token = new URL(first).searchParams.get('token')!;
    const feed = await request(app.getHttpServer())
      .get(`${API}/calendar.ics`)
      .query({ token })
      .expect(200);
    expect(feed.headers['content-type']).toContain('text/calendar');
    expect(feed.text).toContain('SUMMARY:Gọi chúc mừng sinh nhật');
    expect(feed.text).toContain('SUMMARY:Lead Có Hẹn');
    expect(feed.text).not.toContain('0933000001');
    await request(app.getHttpServer())
      .get(`${API}/calendar.ics`)
      .query({ token: 'sai' })
      .expect(404);
    // TENANT-3: a suspended GA stops serving the feed; reactivating brings it back
    const setStatus = (status: string) =>
      ownerDb().query(
        `UPDATE tenants SET status = $2
          WHERE id = (SELECT tenant_id FROM calendar_tokens WHERE token_hash = $1)`,
        [sha256(token), status],
      );
    await setStatus('suspended');
    await request(app.getHttpServer())
      .get(`${API}/calendar.ics`)
      .query({ token })
      .expect(404);
    await setStatus('active');
    await request(app.getHttpServer())
      .get(`${API}/calendar.ics`)
      .query({ token })
      .expect(200);

    await fc.post(`${API}/calendar/token`).expect(201);
    await request(app.getHttpServer())
      .get(`${API}/calendar.ics`)
      .query({ token })
      .expect(404);
  });
});
