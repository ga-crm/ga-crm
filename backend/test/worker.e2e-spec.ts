import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { Queue, QueueEvents } from 'bullmq';
import { Redis } from 'ioredis';
import type { AddressInfo } from 'node:net';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import request from 'supertest';
import { configureApp } from '../src/configure-app.js';
import { outboxJobId } from '../src/core/outbox/outbox-relay.job.js';
import { QueueService } from '../src/core/queue/queue.service.js';
import { SCHEDULE_TZ, servedQueues } from '../src/core/queue/queues.js';
import type { QueueName } from '../src/core/queue/queues.js';
import { NotificationsService } from '../src/modules/notifications/notifications.api.js';
import { RedisIoAdapter } from '../src/modules/realtime/gateway/redis-io.adapter.js';
import {
  RealtimeService,
  RedisPublisher,
} from '../src/modules/realtime/realtime.api.js';
import { stopApp } from './support/app.js';
import { resetTestDatabase } from './support/database.js';
import { demoEmail, seedDemoData } from './support/demo-data.js';
import { ownerDb } from './support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const REDIS_URL = process.env.REDIS_URL!;
const APP_ORIGIN = new URL(process.env.APP_URL!).origin;

/**
 * docs/thiet-ke-he-thong.md sections 2.1, 2.2, 5.4, 8 and 9 (G7 stages 1-2): the worker process
 * runs the BullMQ schedulers and processors, and relays the outbox; the API runs none. What the worker announces reaches the
 * browser's socket on the API through Redis. In tests QUEUE_REDIS_URL is empty, so the queues use
 * Redis database 15 (REDIS_URL), which this suite empties before and after.
 */
describe('Worker process (e2e)', () => {
  let app: INestApplication;
  let worker: TestingModule;
  let publisher: RedisPublisher;
  let redis: Redis;
  const queues = new Map<QueueName, Queue>();
  const events = new Map<QueueName, QueueEvents>();
  const sockets: Socket[] = [];

  const queue = (name: QueueName) => {
    if (!queues.has(name)) {
      queues.set(name, new Queue(name, { connection: { url: REDIS_URL } }));
      events.set(name, new QueueEvents(name, { connection: { url: REDIS_URL } }));
    }
    return queues.get(name)!;
  };

  /** Adds a job as the scheduler would and waits for the worker to finish it. */
  const run = async (name: QueueName, job: string, attempts = 1) => {
    const added = await queue(name).add(job, {}, { attempts });
    await events.get(name)!.waitUntilReady();
    return { job: added, result: added.waitUntilFinished(events.get(name)!, 20_000) };
  };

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

  const connect = (cookie: string) =>
    new Promise<Socket>((resolve, reject) => {
      const { port } = app.getHttpServer().address() as AddressInfo;
      const socket = io(`http://127.0.0.1:${port}`, {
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

  beforeAll(async () => {
    redis = new Redis(REDIS_URL);
    await redis.flushdb();
    // The API as main.ts starts it: Socket.IO on the Redis adapter
    await resetTestDatabase();
    const { AppModule } = await import('../src/app.module.js');
    const apiRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = apiRef.createNestApplication();
    configureApp(app);
    app.useWebSocketAdapter(new RedisIoAdapter(app, REDIS_URL));
    await app.init();
    await app.listen(0);
  });

  afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    await Promise.allSettled([...events.values()].map((item) => item.close()));
    await Promise.allSettled([...queues.values()].map((item) => item.close()));
    await worker?.get(QueueService).close();
    await worker?.close();
    await publisher?.close();
    await stopApp(app);
    await redis.flushdb();
    await redis.quit();
  });

  it('the API declares the rounds but writes no scheduler and serves no queue', async () => {
    expect(await redis.keys('bull:*')).toEqual([]);
  });

  it('section 8.2: the worker keeps one scheduler per round, cron in Vietnam time, and drops one no longer declared', async () => {
    await queue('maintenance').upsertJobScheduler('retired-round', { every: 60_000 });
    const { WorkerModule } = await import('../src/worker.module.js');
    worker = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    await worker.init();
    publisher = new RedisPublisher(REDIS_URL);
    worker.get(RealtimeService).attach(publisher.server);
    await worker.get(QueueService).start(servedQueues([]));

    const schedulers = async (name: QueueName) =>
      (await queue(name).getJobSchedulers())
        .map(({ key, pattern, tz, every }) => ({ key, pattern, tz, every }))
        .sort((a, b) => a.key.localeCompare(b.key));
    expect(await schedulers('reminders')).toEqual([
      { key: 'reminders', pattern: '* * * * *', tz: SCHEDULE_TZ },
    ]);
    expect(await schedulers('notifications')).toEqual([
      { key: 'chat-notices', pattern: '* * * * *', tz: SCHEDULE_TZ },
    ]);
    expect(await schedulers('ai')).toEqual([
      { key: 'ai-automation', pattern: '* * * * *', tz: SCHEDULE_TZ },
    ]);
    expect(await schedulers('maintenance')).toEqual([
      { key: 'outbox-cleanup', pattern: '30 2 * * *', tz: SCHEDULE_TZ },
      { key: 'stalled-imports', pattern: '*/5 * * * *', tz: SCHEDULE_TZ },
    ]);
    // Section 5.4: the relay runs every second, more often than a cron can say
    expect(await schedulers('outbox')).toEqual([
      { key: 'outbox-relay', every: 1000 },
    ]);
  });

  it("a job on a queue runs the module's round in the worker; a job nobody declares fails without a retry", async () => {
    await expect((await run('maintenance', 'stalled-imports')).result).resolves.toBe(0);
    await expect((await run('reminders', 'reminders')).result).resolves.toBe(true);
    await expect((await run('notifications', 'chat-notices')).result).resolves.toBe(true);
    await expect((await run('ai', 'ai-automation')).result).resolves.toBe(true);
    await expect((await run('maintenance', 'outbox-cleanup')).result).resolves.toBe(0);

    const unknown = await run('reminders', 'not-a-round', 3);
    await expect(unknown.result).rejects.toThrow(/no processor for not-a-round/);
    const failed = await queue('reminders').getJob(unknown.job.id!);
    expect(failed?.attemptsMade).toBe(1);
  });

  it('NTF-1: a notification the worker makes reaches its recipient through the API socket, and nobody else (TEN-7)', async () => {
    await seedDemoData(app, PASSWORD);
    const { rows } = await ownerDb().query<{ id: string; tenant_id: string }>(
      `SELECT id, tenant_id FROM users WHERE email = $1`,
      [demoEmail(1, 'fc')],
    );
    const fc = await connect(await signIn('fc'));
    const otherGa = await connect(await signIn('fc', 2));
    const toOtherGa: unknown[] = [];
    otherGa.on('notification.new', (payload: unknown) => toOtherGa.push(payload));
    const arrived = new Promise((resolve) => fc.once('notification.new', resolve));

    await worker
      .get(NotificationsService)
      .notify({ tenantId: rows[0].tenant_id }, [rows[0].id], {
        type: 'LEAD_ASSIGNED',
        link: '/leads',
      });

    // Section 9.2: the event says only that something changed; the bell reads it through REST
    expect(await arrived).toEqual({});
    // The same publish went to every instance; give the other GA's socket the same time
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(toOtherGa).toEqual([]);
  });

  it('section 2.2: a request leaves its notification in the outbox; the worker relays it and the recipient hears it', async () => {
    const fc = await connect(await signIn('fc'));
    const arrived = new Promise((resolve) => fc.once('notification.new', resolve));
    const head = await signIn('head');

    const { body } = await request(app.getHttpServer())
      .post(`${API}/leads`)
      .set('Cookie', head)
      .set('Origin', APP_ORIGIN)
      .send({
        fullName: 'Lead Qua Outbox',
        phone: '0934777001',
        source: 'Facebook',
        consent: true,
        assignedAgentCode: '00100004',
      })
      .expect(201);
    const leadId = body.id as string;

    // The relay scheduler (every second) and the notifications queue do the rest
    expect(await arrived).toEqual({});
    const { rows } = await ownerDb().query<{ id: string; published: boolean; payload: unknown }>(
      `SELECT id::text AS id, published_at IS NOT NULL AS published, payload
         FROM outbox WHERE topic = 'notification.requested' AND payload -> 'data' ->> 'leadId' = $1`,
      [leadId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].published).toBe(true);
    // Section 5.4: ids only, never the name or the phone
    expect(JSON.stringify(rows[0].payload)).not.toMatch(/0934777001|Outbox/);
    const job = await queue('notifications').getJob(outboxJobId(rows[0].id));
    expect(await job?.getState()).toBe('completed');
    const made = await ownerDb().query(
      `SELECT 1 FROM notifications n JOIN users u ON u.id = n.user_id
        WHERE u.email = $1 AND n.type = 'LEAD_ASSIGNED' AND n.data ->> 'leadId' = $2`,
      [demoEmail(1, 'fc'), leadId],
    );
    expect(made.rows).toHaveLength(1);
  });
});
