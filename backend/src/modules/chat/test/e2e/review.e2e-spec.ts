import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const APP_ORIGIN = new URL(process.env.APP_URL!).origin;

type Message = {
  conversationId: string;
  seq: number;
  senderId: string | null;
  kind: 'TEXT' | 'SYSTEM';
  body: string | null;
  data: Record<string, unknown>;
  mentions: string[];
  editedAt: string | null;
  deletedAt: string | null;
};

/** K3 (decided 14/11/2026): the GA head reads conversations, audited. */
describe('Chat: review by the GA head (e2e)', () => {
  let app: INestApplication;
  const ids: Record<string, string> = {};
  const cookies: Record<string, string> = {};

  const signIn = async (key: string, ga = 1) => {
    const res = await request(app.getHttpServer())
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    const cookie = ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .map((line) => line.split(';')[0])
      .find((pair) => pair.startsWith('crm_session='));
    if (!cookie) throw new Error('No session cookie');
    return cookie;
  };
  /** A request as one of the demo users: `as('fc').post(...)`. */
  const as = (who: string) => {
    const server = request(app.getHttpServer());
    const wrap = (test: request.Test) =>
      test.set('Cookie', cookies[who]).set('Origin', APP_ORIGIN);
    return {
      get: (path: string) => wrap(server.get(`${API}${path}`)),
      post: (path: string) => wrap(server.post(`${API}${path}`)),
      patch: (path: string) => wrap(server.patch(`${API}${path}`)),
      put: (path: string) => wrap(server.put(`${API}${path}`)),
      delete: (path: string) => wrap(server.delete(`${API}${path}`)),
    };
  };
  const send = (who: string, conversationId: string, body: string, extra: object = {}) =>
    as(who)
      .post(`/chat/conversations/${conversationId}/messages`)
      .send({ clientMsgId: randomUUID(), body, ...extra })
      .expect(201)
      .then((res) => res.body as Message);
  const direct = async (who: string, withWhom: string) =>
    (await as(who).post('/chat/direct').send({ userId: ids[withWhom] }).expect(201)).body
      .id as string;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    const { rows } = await ownerDb().query<{ id: string; email: string }>(
      `SELECT id, email FROM users WHERE email LIKE '%.gacrm.local'`,
    );
    for (const key of ['head', 'admin', 'bm', 'um', 'fc'])
      ids[key] = rows.find((row) => row.email === demoEmail(1, key))!.id;
    ids.head2 = rows.find((row) => row.email === demoEmail(2, 'head'))!.id;
    for (const key of ['head', 'admin', 'bm', 'um', 'fc'])
      cookies[key] = await signIn(key);
    cookies.head2 = await signIn('head', 2);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('K3: the GA head reads conversations', () => {
    it('lists the GA\'s conversations and reads one, audited each time; Admin too (decided 04/12/2026); nobody else can', async () => {
      const id = await direct('fc', 'um');
      await send('fc', id, 'Tin riêng giữa hai người');

      const list = (await as('head').get('/chat/review?q=Tư vấn').expect(200)).body;
      expect(list.items.map((item: { id: string }) => item.id)).toContain(id);
      const read = (await as('head').get(`/chat/review/${id}/messages`).expect(200)).body;
      expect(read.items.map((message: Message) => message.body)).toContain('Tin riêng giữa hai người');
      const { rows } = await ownerDb().query(
        `SELECT user_id FROM audit_events WHERE action = 'CHAT_READ' AND entity_id = $1`,
        [id],
      );
      expect(rows).toEqual([{ user_id: ids.head }]);

      // Decided 04/12/2026: Admin reads them as the director does, audited under their own name
      const byAdmin = (await as('admin').get('/chat/review?q=Tư vấn').expect(200)).body;
      expect(byAdmin.items.map((item: { id: string }) => item.id)).toContain(id);
      await as('admin').get(`/chat/review/${id}/messages`).expect(200);
      const after = await ownerDb().query(
        `SELECT user_id FROM audit_events WHERE action = 'CHAT_READ' AND entity_id = $1 ORDER BY at`,
        [id],
      );
      expect(after.rows).toEqual([{ user_id: ids.head }, { user_id: ids.admin }]);

      // A line manager is refused, even one taking part in the conversation
      for (const who of ['bm', 'um']) {
        await as(who).get('/chat/review').expect(403);
        await as(who).get(`/chat/review/${id}/messages`).expect(403);
      }
      // TEN-7
      await as('head2').get(`/chat/review/${id}/messages`).expect(404);
    });
  });
});
