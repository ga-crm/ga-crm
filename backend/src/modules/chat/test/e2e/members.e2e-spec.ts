import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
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

/** Realtime slice C3: groups, their members and roles. */
describe('Chat: groups and members (e2e)', () => {
  let app: INestApplication;
  let url: string;
  const ids: Record<string, string> = {};
  const cookies: Record<string, string> = {};
  const sockets: Socket[] = [];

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
  const connect = (who: string) =>
    new Promise<Socket>((resolve, reject) => {
      const socket = io(url, {
        path: '/socket.io',
        transports: ['websocket'],
        reconnection: false,
        forceNew: true,
        extraHeaders: { origin: APP_ORIGIN, cookie: cookies[who] },
      });
      sockets.push(socket);
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  const record = <T>(socket: Socket, event: string) => {
    const seen: T[] = [];
    socket.on(event, (payload: T) => seen.push(payload));
    return seen;
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 150));
  const send = (who: string, conversationId: string, body: string, extra: object = {}) =>
    as(who)
      .post(`/chat/conversations/${conversationId}/messages`)
      .send({ clientMsgId: randomUUID(), body, ...extra })
      .expect(201)
      .then((res) => res.body as Message);
  const messagesOf = async (who: string, id: string, query = '') =>
    (await as(who).get(`/chat/conversations/${id}/messages${query}`).expect(200)).body as {
      items: Message[];
      hasMore: boolean;
    };

  beforeAll(async () => {
    app = await startApp();
    await app.listen(0);
    url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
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

  afterEach(() => {
    for (const socket of sockets.splice(0)) socket.disconnect();
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('groups', () => {
    let group: string;

    it('C3: the creator owns the group; members get the "created" message', async () => {
      const created = await as('head')
        .post('/chat/groups')
        .send({ title: 'Ban kinh doanh 1', memberIds: [ids.bm, ids.um, ids.fc] })
        .expect(201);
      group = created.body.id;
      const detail = (await as('fc').get(`/chat/conversations/${group}`).expect(200)).body;
      expect(detail.kind).toBe('GROUP');
      expect(detail.members.map((member: { id: string; role: string }) => [member.id, member.role])).toEqual(
        expect.arrayContaining([
          [ids.head, 'OWNER'],
          [ids.fc, 'MEMBER'],
        ]),
      );
      const [first] = (await messagesOf('fc', group)).items;
      expect(first).toEqual(
        expect.objectContaining({ kind: 'SYSTEM', data: expect.objectContaining({ event: 'created', actorId: ids.head }) }),
      );
    });

    it('only the owner and admins rename or add people', async () => {
      await as('fc').patch(`/chat/conversations/${group}`).send({ title: 'Đổi tên' }).expect(403);
      await as('head').put(`/chat/conversations/${group}/members/${ids.bm}/role`).send({ role: 'ADMIN' }).expect(204);
      await as('bm').patch(`/chat/conversations/${group}`).send({ title: 'Ban 1 - tháng 11' }).expect(204);
      // Admins cannot make admins
      await as('bm').put(`/chat/conversations/${group}/members/${ids.um}/role`).send({ role: 'ADMIN' }).expect(403);
    });

    it('someone added later does not see what was said before', async () => {
      await send('fc', group, 'Tin trước khi chị Quản trị vào');
      await as('bm').post(`/chat/conversations/${group}/members`).send({ userIds: [ids.admin] }).expect(204);
      const seen = (await messagesOf('admin', group)).items;
      expect(seen.map((message) => message.body)).not.toContain('Tin trước khi chị Quản trị vào');
      expect(seen[0]).toEqual(expect.objectContaining({ kind: 'SYSTEM', data: expect.objectContaining({ event: 'added' }) }));
    });

    it('@mentions keep only current members', async () => {
      const message = await send('um', group, '@Tư vấn viên 1 xem giúp', {
        mentions: [ids.fc, ids.head2, ids.um],
      });
      expect(message.mentions).toEqual([ids.fc]);
    });

    it('an admin removes a member but not the owner; the removed member loses access', async () => {
      await as('bm').delete(`/chat/conversations/${group}/members/${ids.head}`).expect(403);
      const fc = await connect('fc');
      const told = record<{ conversationId: string }>(fc, 'chat.conversation');
      await as('bm').delete(`/chat/conversations/${group}/members/${ids.fc}`).expect(204);
      await settle();
      expect(told).toContainEqual({ conversationId: group });
      await as('fc').get(`/chat/conversations/${group}/messages`).expect(404);
      const list = (await as('fc').get('/chat/conversations').expect(200)).body.items as { id: string }[];
      expect(list.map((item) => item.id)).not.toContain(group);
    });

    it('an owner who leaves hands the group to the earliest admin', async () => {
      await as('head').delete(`/chat/conversations/${group}/members/${ids.head}`).expect(204);
      const detail = (await as('bm').get(`/chat/conversations/${group}`).expect(200)).body;
      expect(detail.members.find((member: { id: string }) => member.id === ids.bm).role).toBe('OWNER');
      const last = (await messagesOf('bm', group)).items.at(-1)!;
      expect(last.data).toEqual(
        expect.objectContaining({ event: 'left', newOwnerId: ids.bm, actorId: ids.head, names: { [ids.bm]: 'Trưởng ban 1' } }),
      );
    });

    it('a muted conversation leaves the chat icon count; pinned ones list first', async () => {
      const before = (await as('um').get('/chat/unread').expect(200)).body.unread as number;
      await send('bm', group, 'Thông báo chung');
      expect((await as('um').get('/chat/unread').expect(200)).body.unread).toBe(before + 1);
      await as('um').put(`/chat/conversations/${group}/prefs`).send({ muted: true, pinned: true }).expect(204);
      expect((await as('um').get('/chat/unread').expect(200)).body.unread).toBeLessThan(before + 1);
      const [first] = (await as('um').get('/chat/conversations').expect(200)).body.items;
      expect(first).toEqual(expect.objectContaining({ id: group, pinned: true, muted: true }));
    });
  });
});
