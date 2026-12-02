import type { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import { ChatNoticesJob } from '../../notices/chat-notices.job.js';
import { PresenceService } from '../../../presence/presence.api.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const APP_ORIGIN = new URL(process.env.APP_URL!).origin;


type Message = { seq: number; body: string | null; data: { files?: { id: string; name: string; kind: string }[] } };

/** Realtime slice C4: unread notices (K6). */
describe('Chat: unread notices (e2e)', () => {
  let app: INestApplication;
  const ids: Record<string, string> = {};
  const cookies: Record<string, string> = {};
  let tenantId: string;

  const signIn = async (key: string, ga = 1) => {
    const res = await request(app.getHttpServer())
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .map((line) => line.split(';')[0])
      .find((pair) => pair.startsWith('crm_session='))!;
  };
  const as = (who: string) => {
    const server = request(app.getHttpServer());
    const wrap = (test: request.Test) => test.set('Cookie', cookies[who]).set('Origin', APP_ORIGIN);
    return {
      get: (path: string) => wrap(server.get(`${API}${path}`)),
      post: (path: string) => wrap(server.post(`${API}${path}`)),
      put: (path: string) => wrap(server.put(`${API}${path}`)),
      delete: (path: string) => wrap(server.delete(`${API}${path}`)),
    };
  };
  const direct = async (who: string, withWhom: string) =>
    (await as(who).post('/chat/direct').send({ userId: ids[withWhom] }).expect(201)).body.id as string;
  const send = async (who: string, id: string, body: string, extra: object = {}) =>
    (
      await as(who)
        .post(`/chat/conversations/${id}/messages`)
        .send({ clientMsgId: randomUUID(), body, ...extra })
        .expect(201)
    ).body as Message;
  const notices = async (key: string, type: string) =>
    (
      await ownerDb().query<{ data: Record<string, unknown>; link: string }>(
        `SELECT data, link FROM notifications WHERE user_id = $1 AND type = $2 ORDER BY created_at`,
        [ids[key], type],
      )
    ).rows;

  beforeAll(async () => {
    const redis = new Redis(process.env.REDIS_URL!);
    await redis.flushdb();
    await redis.quit();
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    const { rows } = await ownerDb().query<{ id: string; email: string; tenant_id: string }>(
      `SELECT id, email, tenant_id FROM users WHERE email LIKE '%.gacrm.local'`,
    );
    for (const key of ['head', 'admin', 'bm', 'um', 'fc'])
      ids[key] = rows.find((row) => row.email === demoEmail(1, key))!.id;
    tenantId = rows.find((row) => row.email === demoEmail(1, 'fc'))!.tenant_id;
    for (const key of ['head', 'admin', 'bm', 'um', 'fc']) cookies[key] = await signIn(key);
    cookies.head2 = await signIn('head', 2);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('unread notices (K6)', () => {
    const age = (id: string, minutes: number) =>
      ownerDb().query(`UPDATE messages SET created_at = now() - make_interval(mins => $2) WHERE conversation_id = $1`, [
        id,
        minutes,
      ]);

    it('tells a member once about messages unread for 5 minutes, and again only after new ones', async () => {
      const id = await direct('head', 'admin');
      await send('head', id, 'một');
      await send('head', id, 'hai');
      const notices = app.get(ChatNoticesJob);

      await notices.tick(new Date());
      expect(await noticesFor()).toHaveLength(0);

      await age(id, 6);
      await notices.tick(new Date());
      await notices.tick(new Date());
      const [notice] = await noticesFor();
      expect(await noticesFor()).toHaveLength(1);
      expect(notice).toEqual({ data: { count: 2, userId: ids.head }, link: `/chat?c=${id}` });

      await send('head', id, 'ba');
      await age(id, 6);
      await notices.tick(new Date());
      expect((await noticesFor()).at(-1)!.data).toEqual({ count: 1, userId: ids.head });

      async function noticesFor() {
        return (await notices_('admin')).filter((row) => row.link === `/chat?c=${id}`);
      }
    });

    it('a muted conversation, a read one, or a member online right now gets no notice', async () => {
      const muted = await direct('um', 'head');
      await send('um', muted, 'tin nhóm im lặng');
      await as('head').put(`/chat/conversations/${muted}/prefs`).send({ muted: true }).expect(204);
      const read = await direct('fc', 'head');
      const last = await send('fc', read, 'đã đọc');
      await as('head').post(`/chat/conversations/${read}/read`).send({ seq: last.seq }).expect(204);
      const online = await direct('admin', 'head');
      await send('admin', online, 'đang online');
      await Promise.all([age(muted, 6), age(read, 6), age(online, 6)]);
      const { rows } = await ownerDb().query<{ member_no: number }>(`SELECT member_no FROM users WHERE id = $1`, [ids.head]);
      const now = new Date();
      await app.get(PresenceService).heartbeat(tenantId, rows[0].member_no, true, now.getTime());

      await app.get(ChatNoticesJob).tick(now);

      const links = (await notices_('head')).map((row) => row.link);
      expect(links).not.toContain(`/chat?c=${muted}`);
      expect(links).not.toContain(`/chat?c=${read}`);
      expect(links).not.toContain(`/chat?c=${online}`);
    });

    it('a group notice names the group; an @mention notifies at once, muted or not', async () => {
      const group = (
        await as('head').post('/chat/groups').send({ title: 'Đội GAD', memberIds: [ids.um, ids.bm] }).expect(201)
      ).body.id as string;
      await as('um').put(`/chat/conversations/${group}/prefs`).send({ muted: true }).expect(204);
      const message = await send('head', group, '@Trưởng nhóm 1 xem giúp', { mentions: [ids.um] });
      await drainOutbox(app);

      const [mention] = (await notices_('um')).filter((row) => row.link.startsWith(`/chat?c=${group}`));
      expect(mention).toEqual({ data: { userId: ids.head, conversationId: group }, link: `/chat?c=${group}&m=${message.seq}` });
      await age(group, 6);
      await app.get(ChatNoticesJob).tick(new Date());
      const listed = (await as('bm').get('/notifications').expect(200)).body.items as { type: string; subject: string }[];
      expect(listed.find((item) => item.type === 'CHAT_UNREAD')?.subject).toBe('Đội GAD');
    });
  });


  // `notices` is the name used inside the tests for the service
  function notices_(key: string) {
    return notices(key, 'CHAT_UNREAD').then(async (unread) => [...unread, ...(await notices(key, 'CHAT_MENTION'))]);
  }
});
