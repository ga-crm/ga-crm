import type { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import type { AddressInfo } from 'node:net';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { ActivityService } from '../../activity/activity.service.js';
import { PresenceService } from '../../online/presence.service.js';
import { presenceKeys, vietnamDay } from '../../shared/presence-bits.rules.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const APP_ORIGIN = new URL(process.env.APP_URL!).origin;

/**
 * Realtime slice C1: daily / weekly / monthly active users. Split from the presence suite
 * (online.e2e-spec.ts), whose earlier cases had head, fc and bm of GA-1 and the head of GA-2 open
 * a socket today; beforeAll does the same so the counts start where they did.
 */
describe('Presence: active users (e2e)', () => {
  let app: INestApplication;
  let url: string;
  let redis: Redis;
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
  const connect = (cookie: string) =>
    new Promise<Socket>((resolve, reject) => {
      const socket = io(url, {
        path: '/socket.io',
        transports: ['websocket'],
        reconnection: false,
        forceNew: true,
        extraHeaders: { origin: APP_ORIGIN, cookie },
      });
      sockets.push(socket);
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  /** Waits until today's activity bitmap of each GA counts the expected people, or fails after two seconds. */
  const counted = async (expected: Map<string, number>) => {
    for (let waited = 0; waited < 2_000; waited += 25) {
      const counts = await Promise.all(
        [...expected.keys()].map((tenantId) =>
          redis.bitcount(presenceKeys(tenantId).day(vietnamDay(Date.now()))),
        ),
      );
      if (
        counts.every((count, index) => count === [...expected.values()][index])
      )
        return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error("Today's activity was not counted");
  };

  beforeAll(async () => {
    redis = new Redis(process.env.REDIS_URL!);
    await redis.flushdb();
    app = await startApp();
    await app.listen(0);
    url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    await seedDemoData(app, PASSWORD);
    app.get(PresenceService).offlineGraceMs = 50;
    for (const [key, ga] of [
      ['head', 1],
      ['fc', 1],
      ['bm', 1],
      ['head', 2],
    ] as const)
      cookies[`${key}${ga}`] = await signIn(key, ga);

    // A socket's first heartbeat counts its user for the day, as in the presence suite
    for (const key of ['head1', 'fc1', 'bm1', 'head2'])
      await connect(cookies[key]);
    const tenantOf = async (ga: number) =>
      (
        await ownerDb().query<{ tenant_id: string }>(
          `SELECT tenant_id FROM users WHERE email = $1`,
          [demoEmail(ga, 'head')],
        )
      ).rows[0].tenant_id;
    await counted(
      new Map([
        [await tenantOf(1), 3],
        [await tenantOf(2), 1],
      ]),
    );
    for (const socket of sockets.splice(0)) socket.disconnect();
    // Let the offline grace timers of those sockets run out
    await new Promise((resolve) => setTimeout(resolve, 150));
  });

  afterAll(async () => {
    await stopApp(app);
    await redis.quit();
  });

  it('counts daily, weekly and monthly active users from the day bitmap, for users.manage only', async () => {
    const res = await request(app.getHttpServer())
      .get(`${API}/presence/activity`)
      .set('Cookie', cookies.head1)
      .expect(200);
    const summary = res.body as {
      live: boolean;
      activeAccounts: number;
      dau: number;
      wau: number;
      mau: number;
      series: { day: string; active: number }[];
    };
    // head, fc and bm signed in and called the API today
    expect(summary.live).toBe(true);
    expect(summary.dau).toBe(3);
    expect(summary.wau).toBe(3);
    expect(summary.mau).toBe(3);
    expect(summary.activeAccounts).toBeGreaterThanOrEqual(3);
    expect(summary.series).toHaveLength(30);
    expect(summary.series.at(-1)).toEqual({
      day: vietnamDay(Date.now()),
      active: 3,
    });

    await request(app.getHttpServer())
      .get(`${API}/presence/activity`)
      .set('Cookie', cookies.fc1)
      .expect(403);
  });

  it('keeps the day in PostgreSQL, and puts it back when Redis loses it', async () => {
    await app.get(ActivityService).snapshot(Date.now());
    const { rows } = await ownerDb().query<{ active: number }>(
      `SELECT active FROM activity_days WHERE day = $1::date`,
      [vietnamDay(Date.now())],
    );
    // GA-1: head, fc, bm; GA-2: head
    expect(rows.map((row) => row.active).sort((a, b) => a - b)).toEqual([1, 3]);

    await redis.flushdb();
    const res = await request(app.getHttpServer())
      .get(`${API}/presence/activity`)
      .set('Cookie', cookies.head1)
      .expect(200);
    expect(res.body.dau).toBe(3);
    expect(res.body.mau).toBe(3);
    const keys = await redis.keys('t:*:dau:*');
    expect(keys.length).toBeGreaterThan(0);
  });
});
