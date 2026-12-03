import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Redis } from 'ioredis';
import type { AddressInfo } from 'node:net';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import request from 'supertest';
import { configureApp } from '../src/configure-app.js';
import { configureRealtime, useApiSockets } from '../src/configure-realtime.js';
import { NotificationsService } from '../src/modules/notifications/notifications.api.js';
import { PresenceService } from '../src/modules/presence/presence.api.js';
import { RealtimeService } from '../src/modules/realtime/realtime.api.js';
import { stopApp } from './support/app.js';
import { resetTestDatabase } from './support/database.js';
import { demoEmail, seedDemoData } from './support/demo-data.js';
import { ownerDb } from './support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const REDIS_URL = process.env.REDIS_URL!;
const APP_ORIGIN = new URL(process.env.APP_URL!).origin;

/**
 * docs/thiet-ke-he-thong.md sections 2.1 and 9 (G7 stage 4): the realtime process holds the
 * sockets and serves no REST; the API, booted as in production (REALTIME_IN_API=false), serves no
 * socket and reaches the realtime process through Redis: its events arrive, its session revocations
 * end sockets there, and another GA gets nothing (TEN-7). Redis database 15, emptied before and after.
 */
describe('Realtime process (e2e)', () => {
  let api: INestApplication;
  let realtime: INestApplication;
  let redis: Redis;
  let tenantId: string;
  const ids: Record<string, string> = {};
  const sockets: Socket[] = [];

  const portOf = (app: INestApplication) =>
    (app.getHttpServer().address() as AddressInfo).port;

  const signIn = async (key: string, ga = 1) => {
    const res = await request(api.getHttpServer())
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .map((line) => line.split(';')[0])
      .find((pair) => pair.startsWith('crm_session='))!;
  };

  /** Connects like the browser does, to the realtime process unless told otherwise. */
  const connect = (cookie: string, to: INestApplication = realtime, origin = APP_ORIGIN) =>
    new Promise<Socket>((resolve, reject) => {
      const socket = io(`http://127.0.0.1:${portOf(to)}`, {
        path: '/socket.io',
        transports: ['websocket'],
        reconnection: false,
        forceNew: true,
        extraHeaders: { origin, cookie },
      });
      sockets.push(socket);
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });

  const record = <T = unknown>(socket: Socket, event: string) => {
    const seen: T[] = [];
    socket.on(event, (payload: T) => seen.push(payload));
    return seen;
  };
  const disconnected = (socket: Socket) =>
    new Promise<string>((resolve) => socket.once('disconnect', resolve));
  /** Waits until the condition holds, or fails after three seconds (events cross Redis). */
  const until = async (condition: () => boolean | Promise<boolean>) => {
    for (let waited = 0; waited < 3_000; waited += 25) {
      if (await condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('Timed out');
  };
  /** Long enough for an event that should not come to have crossed Redis if it were sent. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

  beforeAll(async () => {
    redis = new Redis(REDIS_URL);
    await redis.flushdb();
    await resetTestDatabase();
    const { AppModule } = await import('../src/app.module.js');
    const apiRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    api = apiRef.createNestApplication();
    configureApp(api);
    // The API as main.ts starts it in production: the sockets live in the realtime process
    expect(useApiSockets(api, false)).toBe(false);
    await api.init();
    await api.listen(0);

    // The realtime process as realtime.ts starts it, booted on its own
    const { RealtimeAppModule } = await import('../src/realtime-app.module.js');
    const realtimeRef = await Test.createTestingModule({
      imports: [RealtimeAppModule],
    }).compile();
    realtime = realtimeRef.createNestApplication({ bodyParser: false });
    configureRealtime(realtime);
    await realtime.init();
    await realtime.listen(0);
    realtime.get(PresenceService).offlineGraceMs = 50;

    await seedDemoData(api, PASSWORD);
    const { rows } = await ownerDb().query<{ id: string; email: string; tenant_id: string }>(
      `SELECT id, email, tenant_id FROM users WHERE email = ANY($1)`,
      [[demoEmail(1, 'fc'), demoEmail(1, 'bm'), demoEmail(1, 'um'), demoEmail(2, 'fc')]],
    );
    for (const row of rows) ids[row.email] = row.id;
    tenantId = rows.find((row) => row.email === demoEmail(1, 'fc'))!.tenant_id;
  });

  afterEach(async () => {
    for (const socket of sockets.splice(0)) socket.disconnect();
    // Let the offline grace timers of those sockets run out
    await new Promise((resolve) => setTimeout(resolve, 150));
  });

  afterAll(async () => {
    await realtime?.close();
    await stopApp(api);
    await redis.flushdb();
    await redis.quit();
  });

  it('the realtime process serves sockets and no REST; the API serves REST and no socket', async () => {
    const cookie = await signIn('fc');
    await expect(connect(cookie)).resolves.toBeTruthy();
    await expect(connect(cookie, api)).rejects.toThrow();

    await request(realtime.getHttpServer()).get('/health').expect(200, { status: 'ok' });
    for (const path of [`${API}/health`, `${API}/auth/me`, '/docs'])
      await request(realtime.getHttpServer())
        .get(path)
        .set('Cookie', cookie)
        .expect(404, { error: 'not_found' });
    await request(realtime.getHttpServer())
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(1, 'fc'), password: PASSWORD })
      .expect(404, { error: 'not_found' });
    // USER-18: the realtime process checks the session and the origin as the API did
    await expect(connect('crm_session=not-a-real-token')).rejects.toThrow('unauthenticated');
    await expect(connect(cookie, realtime, 'https://evil.example')).rejects.toThrow('forbidden_origin');
  });

  it('NTF-1: what the API publishes reaches the socket on the realtime process, and only its user (TEN-7)', async () => {
    const fcCookie = await signIn('fc');
    const fc = await connect(fcCookie);
    const otherTab = await connect(fcCookie);
    const bm = await connect(await signIn('bm'));
    const otherGa = await connect(await signIn('fc', 2));
    const toFc = record(fc, 'notification.new');
    const toBm = record(bm, 'notification.new');
    const toOtherGa = record(otherGa, 'notification.new');
    const reads = record(otherTab, 'notification.read');
    const readsOtherGa = record(otherGa, 'notification.read');

    await api.get(NotificationsService).notify({ tenantId }, [ids[demoEmail(1, 'fc')]], {
      type: 'LEAD_ASSIGNED',
      link: '/leads',
    });
    // A REST request on the API whose event goes out after its commit
    await request(api.getHttpServer())
      .post(`${API}/notifications/read`)
      .set('Cookie', fcCookie)
      .set('Origin', APP_ORIGIN)
      .send({ all: true })
      .expect(204);

    await until(() => toFc.length === 1 && reads.length === 1);
    await settle();
    expect(toFc).toHaveLength(1);
    expect(reads).toHaveLength(1);
    expect(toBm).toHaveLength(0);
    expect(toOtherGa).toHaveLength(0);
    expect(readsOtherGa).toHaveLength(0);
    // The API sees the user connected on the other process
    expect(await api.get(RealtimeService).isConnected(ids[demoEmail(1, 'fc')])).toBe(true);
    expect(await api.get(RealtimeService).isConnected(ids[demoEmail(1, 'um')])).toBe(false);
  });

  it('USER-17: a session revoked through the API ends its socket on the realtime process; another GA keeps its own (TEN-7)', async () => {
    const phone = await signIn('fc');
    const laptop = await signIn('fc');
    const phoneSocket = await connect(phone);
    const laptopSocket = await connect(laptop);
    const otherGa = await connect(await signIn('fc', 2));
    const ended = record(phoneSocket, 'session.ended');
    const endedOtherGa = record(otherGa, 'session.ended');
    const gone = disconnected(phoneSocket);

    await request(api.getHttpServer())
      .post(`${API}/auth/sign-out`)
      .set('Cookie', phone)
      .set('Origin', APP_ORIGIN)
      .expect((res) => expect(res.status).toBeLessThan(300));

    expect(await gone).toBe('io server disconnect');
    expect(ended).toHaveLength(1);
    await settle();
    expect(laptopSocket.connected).toBe(true);
    expect(otherGa.connected).toBe(true);
    expect(endedOtherGa).toHaveLength(0);
    await expect(connect(phone)).rejects.toThrow('unauthenticated');
  });

  it('TENANT-3: the API\'s re-check of a GA ends the sockets it holds on the realtime process, and no other GA\'s', async () => {
    const um = await connect(await signIn('um'));
    const otherGa = await connect(await signIn('fc', 2));
    const gone = disconnected(um);

    await api.get(RealtimeService).recheckTenant(tenantId);
    await settle();
    // Nothing changed yet: every session still holds
    expect(um.connected).toBe(true);
    await ownerDb().query(`UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1`, [
      ids[demoEmail(1, 'um')],
    ]);
    await api.get(RealtimeService).recheckTenant(tenantId);

    expect(await gone).toBe('io server disconnect');
    await settle();
    expect(otherGa.connected).toBe(true);
  });

  it('the realtime process sweeps its own sockets; the API has none to sweep', async () => {
    const socket = await connect(await signIn('bm'));
    const gone = disconnected(socket);
    await ownerDb().query(`UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1`, [
      ids[demoEmail(1, 'bm')],
    ]);

    await api.get(RealtimeService).recheckLocal();
    await settle();
    expect(socket.connected).toBe(true);
    expect(api.get(RealtimeService).localTenantIds()).toEqual([]);
    expect(realtime.get(RealtimeService).localTenantIds()).toContain(tenantId);

    await realtime.get(RealtimeService).recheckLocal();
    expect(await gone).toBe('io server disconnect');
  });

  it('C1 and C2: presence and typing run in the realtime process and show through the API', async () => {
    const fcCookie = await signIn('fc');
    const umCookie = await signIn('um');
    const fc = await connect(fcCookie);
    const presence = async () =>
      (await request(api.getHttpServer()).get(`${API}/presence`).set('Cookie', umCookie).expect(200))
        .body as { online: string[] };
    await until(async () => (await presence()).online.includes(ids[demoEmail(1, 'fc')]));

    const conversation = (
      await request(api.getHttpServer())
        .post(`${API}/chat/direct`)
        .set('Cookie', fcCookie)
        .set('Origin', APP_ORIGIN)
        .send({ userId: ids[demoEmail(1, 'um')] })
        .expect(201)
    ).body.id as string;
    const um = await connect(umCookie);
    const otherGa = await connect(await signIn('fc', 2));
    const toUm = record(um, 'chat.typing');
    const toSelf = record(fc, 'chat.typing');
    const toOtherGa = record(otherGa, 'chat.typing');
    fc.emit('chat.typing', { conversationId: conversation });

    await until(() => toUm.length === 1);
    await settle();
    expect(toUm).toEqual([{ conversationId: conversation, userId: ids[demoEmail(1, 'fc')] }]);
    expect(toSelf).toHaveLength(0);
    expect(toOtherGa).toHaveLength(0);

    // The last socket closes: offline after the grace period
    fc.disconnect();
    await until(async () => !(await presence()).online.includes(ids[demoEmail(1, 'fc')]));
  });
});
