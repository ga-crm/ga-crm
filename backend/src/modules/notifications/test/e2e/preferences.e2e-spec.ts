import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import { connection } from '../../../../../test/support/collections.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;

/** NTF-3: each person turns events on and off. Moved from the notifications suite in G4. */
describe('Notification preferences (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let tenantId: string;
  const userIds: Record<string, string> = {};
  let leadId: string;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  /** Notifications of one user and type, straight from the database. */
  const stored = (key: string, type: string) =>
    connection
      .collection('notifications')
      .find({ tenantId, userId: userIds[key], type })
      .sort({ _id: 1 })
      .toArray();

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc] = await Promise.all([as('head'), as('fc')]);
    tenantId = (await head.get(`${API}/me`).expect(200)).body.tenant
      .id as string;
    const user = await connection
      .collection('users')
      .findOne({ email: demoEmail(1, 'fc') });
    userIds.fc = user!._id;
    // What the delivery cases left before this one ran: FC's lead, and one comment on it by
    // someone else that FC heard about (CMT-5)
    leadId = (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: 'Lead Thông Báo',
          phone: '0934000001',
          source: 'Facebook',
          consent: true,
          assignedAgentCode: FC,
        })
        .expect(201)
    ).body.id;
    await head
      .post(`${API}/leads/${leadId}/comments`)
      .send({ body: 'Gọi lại trong hôm nay nhé' })
      .expect(201);
    await drainOutbox(app);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('NTF-3: a user turns an event off and stops receiving it', async () => {
    await fc
      .put(`${API}/notifications/prefs`)
      .send({ items: [{ type: 'LEAD_COMMENT', inApp: false }] })
      .expect(204);
    await fc
      .put(`${API}/notifications/prefs`)
      .send({ items: [{ type: 'NOT_A_TYPE', inApp: false }] })
      .expect(400);
    const prefs = (await fc.get(`${API}/notifications/prefs`).expect(200)).body
      .items as { type: string; inApp: boolean }[];
    expect(prefs.find((item) => item.type === 'LEAD_COMMENT')?.inApp).toBe(
      false,
    );
    expect(prefs.find((item) => item.type === 'TASK_DUE')?.inApp).toBe(true);
    // Decided 23/12/2026: only the events one's role is told of are there to choose
    const theirs = (await head.get(`${API}/notifications/prefs`).expect(200)).body
      .items as { type: string }[];
    const names = (items: { type: string }[]) => items.map((item) => item.type);
    expect(names(prefs)).not.toContain('TEAM_LEAD');
    expect(names(prefs)).not.toContain('CLIENT_SIGNALS');
    expect(names(theirs)).not.toContain('TEAM_LEAD');
    expect(names(theirs)).toEqual(expect.arrayContaining(['TEAM_COMMENT', 'TEAM_OVERDUE']));
    await head
      .post(`${API}/leads/${leadId}/comments`)
      .send({ body: 'Thêm một góp ý' })
      .expect(201);
    await drainOutbox(app);
    expect(await stored('fc', 'LEAD_COMMENT')).toHaveLength(1);
    await fc
      .put(`${API}/notifications/prefs`)
      .send({ items: [{ type: 'LEAD_COMMENT', inApp: true }] })
      .expect(204);
  });
});
