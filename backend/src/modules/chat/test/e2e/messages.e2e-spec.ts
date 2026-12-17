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

/** Realtime slices C2 and C4: messages of a conversation, read marks, typing, search. */
describe('Chat: messages (e2e)', () => {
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
  const direct = async (who: string, withWhom: string) =>
    (await as(who).post('/chat/direct').send({ userId: ids[withWhom] }).expect(201)).body
      .id as string;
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

  describe('one-to-one', () => {
    it('pushes each new message to the members only, and counts it unread for the other one', async () => {
      const id = await direct('bm', 'head');
      const gad = await connect('head');
      const outsider = await connect('fc');
      const toGad = record<Message>(gad, 'chat.message');
      const toOutsider = record<Message>(outsider, 'chat.message');
      const before = (await as('head').get('/chat/unread').expect(200)).body.unread as number;

      const sent = await send('bm', id, 'Chào anh, mai họp lúc 9 giờ nhé');
      await settle();

      expect(sent.seq).toBe(1);
      expect(toGad).toEqual([expect.objectContaining({ conversationId: id, seq: 1, body: sent.body })]);
      expect(toOutsider).toHaveLength(0);
      expect((await as('head').get('/chat/unread').expect(200)).body.unread).toBe(before + 1);
      // Your own message is read
      const mine = (await as('bm').get('/chat/conversations').expect(200)).body.items.find(
        (item: { id: string }) => item.id === id,
      );
      expect(mine.unread).toBe(0);
      expect(mine.lastMessage.body).toBe(sent.body);
    });

    it('numbers messages 1, 2, 3... with no gap even when sent at once', async () => {
      const id = await direct('um', 'head');
      const sent = await Promise.all(
        Array.from({ length: 10 }, (_, index) => send(index % 2 ? 'um' : 'head', id, `tin ${index}`)),
      );
      expect(sent.map((message) => message.seq).sort((a, b) => a - b)).toEqual(
        Array.from({ length: 10 }, (_, index) => index + 1),
      );
    });

    it('a retried send with the same clientMsgId is one message', async () => {
      const id = await direct('admin', 'head');
      const clientMsgId = randomUUID();
      const [a, b] = await Promise.all(
        [1, 2].map(() =>
          as('admin')
            .post(`/chat/conversations/${id}/messages`)
            .send({ clientMsgId, body: 'gửi hai lần' })
            .expect(201),
        ),
      );
      expect(a.body.seq).toBe(b.body.seq);
      expect((await messagesOf('head', id)).items).toHaveLength(1);
    });

    it('marking read clears the count and tells the sender, who sees it as "seen"', async () => {
      const id = await direct('admin', 'um');
      await send('admin', id, 'một');
      const second = await send('admin', id, 'hai');
      const admin = await connect('admin');
      const reads = record<{ userId: string; seq: number }>(admin, 'chat.read');

      await as('um').post(`/chat/conversations/${id}/read`).send({ seq: 99 }).expect(204);
      await settle();

      expect(reads).toEqual([expect.objectContaining({ userId: ids.um, seq: second.seq })]);
      const detail = (await as('admin').get(`/chat/conversations/${id}`).expect(200)).body;
      expect(detail.members.find((member: { id: string }) => member.id === ids.um).lastReadSeq).toBe(second.seq);
      // Never goes back
      await as('um').post(`/chat/conversations/${id}/read`).send({ seq: 1 }).expect(204);
      const after = (await as('admin').get(`/chat/conversations/${id}`).expect(200)).body;
      expect(after.members.find((member: { id: string }) => member.id === ids.um).lastReadSeq).toBe(second.seq);
    });

    it('the author edits within 15 minutes and recalls (text wiped); nobody else can', async () => {
      const id = await direct('fc', 'head');
      const message = await send('fc', id, 'Số CCCD của khách là 012345678901');
      const gad = await connect('head');
      const updates = record<{ seq: number }>(gad, 'chat.updated');

      await as('head').patch(`/chat/conversations/${id}/messages/${message.seq}`).send({ body: 'x' }).expect(404);
      await as('fc').patch(`/chat/conversations/${id}/messages/${message.seq}`).send({ body: 'Sửa lại' }).expect(204);
      await as('fc').delete(`/chat/conversations/${id}/messages/${message.seq}`).expect(204);
      await settle();

      const [stored] = (await messagesOf('head', id)).items;
      expect(stored.body).toBeNull();
      expect(stored.deletedAt).not.toBeNull();
      expect(updates.map((update) => update.seq)).toEqual([message.seq, message.seq]);
      const { rows } = await ownerDb().query(`SELECT body FROM messages WHERE id = $1`, [
        (message as unknown as { id: string }).id,
      ]);
      expect(rows[0].body).toBeNull();

      const old = await send('fc', id, 'cũ');
      await ownerDb().query(
        `UPDATE messages SET created_at = now() - interval '16 minutes' WHERE conversation_id = $1 AND seq = $2`,
        [id, old.seq],
      );
      const late = await as('fc').patch(`/chat/conversations/${id}/messages/${old.seq}`).send({ body: 'muộn' });
      expect(late.status).toBe(409);
      expect(late.body.error).toBe('chat_edit_window_closed');
    });

    it('typing reaches the other member only', async () => {
      const id = await direct('admin', 'um');
      const marketing = await connect('admin');
      const um = await connect('um');
      const toUm = record<{ userId: string }>(um, 'chat.typing');
      const toSelf = record(marketing, 'chat.typing');

      marketing.emit('chat.typing', { conversationId: id });
      await settle();

      expect(toUm).toEqual([{ conversationId: id, userId: ids.admin }]);
      expect(toSelf).toHaveLength(0);
      // Someone outside the conversation is not heard
      const outsider = await connect('bm');
      outsider.emit('chat.typing', { conversationId: id });
      await settle();
      expect(toUm).toHaveLength(1);
    });
  });

  describe('search', () => {
    it('finds one\'s own conversations\' messages without diacritics; not others\', not recalled ones', async () => {
      const id = await direct('bm', 'um');
      await send('bm', id, 'Khách hàng Nguyễn Văn Ánh muốn mua bảo hiểm sức khỏe');
      const recalled = await send('bm', id, 'Khách hàng cũ đã hủy hợp đồng');
      await as('bm').delete(`/chat/conversations/${id}/messages/${recalled.seq}`).expect(204);

      const found = (await as('um').get('/chat/search?q=khach hang nguyen').expect(200)).body.items as { body: string; conversationId: string }[];
      expect(found.map((item) => item.body)).toEqual(['Khách hàng Nguyễn Văn Ánh muốn mua bảo hiểm sức khỏe']);
      expect(found[0]).toEqual(expect.objectContaining({ conversationId: id, conversationTitle: 'Trưởng ban 1' }));
      expect((await as('fc').get('/chat/search?q=khach hang nguyen').expect(200)).body.items).toHaveLength(0);
      expect((await as('head2').get('/chat/search?q=khach').expect(200)).body.items).toHaveLength(0);
      // LIKE wildcards are plain characters
      expect((await as('um').get('/chat/search?q=%25%25').expect(200)).body.items).toHaveLength(0);
      await as('um').get('/chat/search?q=k').expect(400);
    });

    it('someone added to a group later does not find what was said before', async () => {
      const group = (
        await as('bm').post('/chat/groups').send({ title: 'Nhóm tìm kiếm', memberIds: [ids.um] }).expect(201)
      ).body.id as string;
      await send('bm', group, 'Mật mã phòng họp 2468');
      await as('bm').post(`/chat/conversations/${group}/members`).send({ userIds: [ids.fc] }).expect(204);
      expect((await as('fc').get('/chat/search?q=phong hop').expect(200)).body.items).toHaveLength(0);
      expect((await as('um').get('/chat/search?q=phong hop').expect(200)).body.items).toHaveLength(1);
    });
  });

  /** Decided 18/12/2026 (owner): Fluent stickers, kept as a code. */
  describe('stickers', () => {
    const post = (who: string, id: string, payload: object) =>
      as(who).post(`/chat/conversations/${id}/messages`).send({ clientMsgId: randomUUID(), ...payload });

    it('a sticker is a message of its own, read by the other member, never edited, wiped when recalled', async () => {
      const id = await direct('fc', 'bm');
      const sent = (await post('fc', id, { sticker: 'thanks' }).expect(201)).body;
      expect(sent).toMatchObject({ kind: 'TEXT', body: '', data: { sticker: 'thanks' } });

      const items = (await as('bm').get(`/chat/conversations/${id}/messages`).expect(200)).body.items;
      expect(items.at(-1).data).toEqual({ sticker: 'thanks' });
      const list = (await as('bm').get('/chat/conversations').expect(200)).body.items;
      expect(list.find((item: { id: string }) => item.id === id).lastMessage.data).toEqual({ sticker: 'thanks' });

      await as('fc').patch(`/chat/conversations/${id}/messages/${sent.seq}`).send({ body: 'chữ' }).expect(400);
      await as('fc').delete(`/chat/conversations/${id}/messages/${sent.seq}`).expect(204);
      const after = (await as('bm').get(`/chat/conversations/${id}/messages`).expect(200)).body.items;
      expect(after.at(-1)).toMatchObject({ data: {}, deletedAt: expect.any(String) });
    });

    it('only a sticker of the set, and never with text', async () => {
      const id = await direct('fc', 'bm');
      expect((await post('fc', id, { sticker: 'https://example.com/a.png' }).expect(400)).body.error).toBe('invalid_input');
      await post('fc', id, { sticker: 'nope' }).expect(400);
      await post('fc', id, { sticker: 'like', body: 'và chữ' }).expect(400);
      await post('fc', id, { sticker: 'like' }).expect(201);
    });
  });
});
