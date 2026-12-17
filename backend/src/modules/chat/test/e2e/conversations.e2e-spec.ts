import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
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

/** Realtime slice C2: one-to-one conversations, K1 (decided 14/11/2026). */
describe('Chat: conversations (e2e)', () => {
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

  describe('one-to-one', () => {
    it('K1: anyone in the GA opens one conversation per pair, whoever starts it', async () => {
      const first = await direct('admin', 'fc');
      const again = await direct('fc', 'admin');
      expect(again).toBe(first);
      // Until someone writes, it is listed only for whoever opened it first
      const listed = async (who: string) =>
        ((await as(who).get('/chat/conversations').expect(200)).body.items as { id: string }[]).map((item) => item.id);
      expect(await listed('admin')).toContain(first);
      expect(await listed('fc')).not.toContain(first);
      await send('fc', first, 'Chào chị');
      expect(await listed('fc')).toContain(first);
    });

    it('TEN-7: a user of another GA is not found, and neither is their conversation', async () => {
      await as('fc').post('/chat/direct').send({ userId: ids.head2 }).expect(404);
      const id = await direct('fc', 'um');
      await as('head2').get(`/chat/conversations/${id}`).expect(404);
      await as('head2').get(`/chat/conversations/${id}/messages`).expect(404);
      await as('head2')
        .post(`/chat/conversations/${id}/messages`)
        .send({ clientMsgId: randomUUID(), body: 'xin chào' })
        .expect(404);
    });

    it('a non-member of a conversation in the same GA gets 404', async () => {
      const id = await direct('fc', 'um');
      await as('bm').get(`/chat/conversations/${id}/messages`).expect(404);
    });
  });

  /** Decided 18/12/2026 (owner): deleting a conversation hides it on one side only, as Facebook does. */
  describe('delete on my side', () => {
    const listed = async (who: string) =>
      ((await as(who).get('/chat/conversations').expect(200)).body.items as { id: string }[]).map((item) => item.id);
    const bodies = async (who: string, id: string) =>
      ((await as(who).get(`/chat/conversations/${id}/messages`).expect(200)).body.items as Message[])
        .filter((message) => message.kind === 'TEXT')
        .map((message) => message.body);

    it('hides the messages and the conversation for me only, and audits it without text', async () => {
      const id = await direct('bm', 'um');
      await send('bm', id, 'Tin thứ nhất');
      await send('um', id, 'Tin thứ hai');
      await as('bm').delete(`/chat/conversations/${id}`).expect(204);

      expect(await listed('bm')).not.toContain(id);
      expect(await bodies('bm', id)).toEqual([]);
      expect((await as('bm').get('/chat/unread').expect(200)).body.unread).toBe(0);
      // The other side and the GA head's review keep every message (K3)
      expect(await listed('um')).toContain(id);
      expect(await bodies('um', id)).toEqual(['Tin thứ nhất', 'Tin thứ hai']);
      const review = (await as('head').get(`/chat/review/${id}/messages`).expect(200)).body.items as Message[];
      expect(review.filter((message) => message.kind === 'TEXT')).toHaveLength(2);

      const { rows } = await ownerDb().query<{ action: string; meta: Record<string, unknown> }>(
        `SELECT action, meta FROM audit_events WHERE entity = 'conversation_history' AND entity_id = $1`,
        [id],
      );
      expect(rows).toEqual([{ action: 'DELETE', meta: { upToSeq: 2 } }]);
    });

    it('a newer message brings it back, without what was deleted', async () => {
      const id = await direct('admin', 'um');
      await send('admin', id, 'Cũ');
      await as('admin').delete(`/chat/conversations/${id}`).expect(204);
      await send('um', id, 'Mới');
      expect(await listed('admin')).toContain(id);
      expect(await bodies('admin', id)).toEqual(['Mới']);
      const items = (await as('admin').get('/chat/conversations').expect(200)).body.items as { id: string; unread: number }[];
      expect(items.find((item) => item.id === id)?.unread).toBe(1);
    });

    it('opening the conversation again lists it, still without the deleted messages', async () => {
      const id = await direct('head', 'bm');
      await send('head', id, 'Đã xóa');
      await as('head').delete(`/chat/conversations/${id}`).expect(204);
      expect(await direct('head', 'bm')).toBe(id);
      expect(await listed('head')).toContain(id);
      expect(await bodies('head', id)).toEqual([]);
    });

    it('TEN-7: only a member deletes; another GA and a non-member get 404', async () => {
      const id = await direct('fc', 'bm');
      await send('fc', id, 'Riêng');
      await as('um').delete(`/chat/conversations/${id}`).expect(404);
      await as('head2').delete(`/chat/conversations/${id}`).expect(404);
      expect(await bodies('fc', id)).toEqual(['Riêng']);
    });
  });

  /** Decided 18/12/2026 (owner): people's photos show in the chat. */
  it('the list, the conversation and the people to write to carry each photo', async () => {
    const photo = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#2a7' } }).png().toBuffer();
    await as('um').put('/users/me/avatar').attach('file', photo, 'a.png').expect(204);
    const id = await direct('fc', 'um');
    await send('fc', id, 'Ảnh đẹp');

    const items = (await as('fc').get('/chat/conversations').expect(200)).body.items as { id: string; other: { avatarAt: string | null } }[];
    expect(items.find((item) => item.id === id)?.other.avatarAt).toEqual(expect.any(String));
    const detail = (await as('fc').get(`/chat/conversations/${id}`).expect(200)).body as { members: { id: string; avatarAt: string | null }[] };
    expect(detail.members.find((member) => member.id === ids.um)?.avatarAt).toEqual(expect.any(String));
    expect(detail.members.find((member) => member.id === ids.fc)?.avatarAt).toBeNull();
    const people = (await as('fc').get('/chat/people').expect(200)).body.items as { id: string; avatarAt: string | null }[];
    expect(people.find((person) => person.id === ids.um)?.avatarAt).toEqual(expect.any(String));
  });
});
