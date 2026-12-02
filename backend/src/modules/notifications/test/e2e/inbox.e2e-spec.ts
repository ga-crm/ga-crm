import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;
type Item = {
  id: string;
  type: string;
  data: Record<string, string | number>;
  subject: string | null;
  link: string;
  read: boolean;
};

/** Section 17.12: one's own notifications, the bell and marking read (NTF-1). Moved from the notifications suite in G4. */
describe('Notification inbox (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let head2: Agent;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const inbox = async (agent: Agent, query: Record<string, string> = {}) =>
    (
      await agent
        .get(`${API}/notifications`)
        .query({ pageSize: '50', ...query })
        .expect(200)
    ).body as { items: Item[]; total: number; unread: number };

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, head2] = await Promise.all([
      as('head'),
      as('fc'),
      as('head', 2),
    ]);
    // What the delivery cases left in FC's inbox before this one ran: unread notices
    for (const phone of ['0934000001', '0934000002'])
      await head
        .post(`${API}/leads`)
        .send({
          fullName: 'Lead Thông Báo',
          phone,
          source: 'Facebook',
          consent: true,
          assignedAgentCode: FC,
        })
        .expect(201);
    await drainOutbox(app);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it("Section 17.12: marking read touches only one's own notifications (TEN-7)", async () => {
    const before = await inbox(fc);
    const first = before.items[0];
    expect((await inbox(head2)).items).toHaveLength(0);
    // GA-2 cannot mark GA-1's notifications
    await head2
      .post(`${API}/notifications/read`)
      .send({ ids: [first.id] })
      .expect(204);
    expect((await inbox(fc)).unread).toBe(before.unread);
    await fc
      .post(`${API}/notifications/read`)
      .send({ ids: [first.id] })
      .expect(204);
    const after = await inbox(fc);
    expect(after.unread).toBe(before.unread - 1);
    expect(after.items.find((item) => item.id === first.id)?.read).toBe(true);
    expect(
      (await inbox(fc, { unreadOnly: 'true' })).items.every(
        (item) => !item.read,
      ),
    ).toBe(true);
    await fc.post(`${API}/notifications/read`).send({ all: true }).expect(204);
    expect((await inbox(fc)).unread).toBe(0);
    await request(app.getHttpServer()).get(`${API}/notifications`).expect(401);
  });
});
