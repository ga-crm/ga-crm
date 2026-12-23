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
import { TenantDb } from '../src/core/tenancy/tenant-db.js';
import { SCHEDULE_TZ, servedQueues } from '../src/core/queue/queues.js';
import type { QueueName } from '../src/core/queue/queues.js';
import { importJobId } from '../src/modules/imports/shared/import.constants.js';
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
  let heavy: TestingModule | undefined;
  let heavyPublisher: RedisPublisher | undefined;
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

  /** Signs the GA head in and sends a validated 01_Agents file of 2,000 new agents; returns its id. */
  const largeImport = async (prefix: string) => {
    const cookie = await signIn('head');
    const api = (method: 'get' | 'post', path: string) =>
      request(app.getHttpServer())[method](`${API}${path}`).set('Cookie', cookie).set('Origin', APP_ORIGIN);
    const headers = [
      'Quản lý',
      'Tư vấn tài chính',
      'Giới tính',
      'Ngày sinh',
      'Trạng thái',
      'Điện thoại',
      'Ngày bắt đầu hoạt động',
      'Ngày chấm dứt hoạt động',
      'office_code',
    ];
    const { body } = await api('post', '/imports')
      .send({
        fileName: 'cay-qua-worker.xlsx',
        snapshotDate: '2026-12-03',
        kind: 'SUCCESS',
        scope: 'AGENTS',
        sheets: [{ name: '01_Agents', headers }],
      })
      .expect(201);
    const id = body.id as string;
    const present = (body.sheets as { present: number[] }[])[0].present;
    const codes = Array.from({ length: 2_000 }, (_, index) => `${prefix}${String(index).padStart(6, '0')}`);
    for (let at = 0; at < codes.length; at += 500)
      await api('post', `/imports/${id}/rows`)
        .send({
          sheet: '01_Agents',
          rows: codes.slice(at, at + 500).map((code, index) => {
            const row = ['SUM: 00100001-Chủ GA', `FC: ${code}-Tư vấn ${code}`, '', '', 'Đang hoạt động', '', '01/01/2024', '', ''];
            return { r: 2 + at + index, c: present.map((column) => row[column] ?? null) };
          }),
        })
        .expect(200);
    await api('post', `/imports/${id}/validate`).expect(200);
    return { id, cookie, api };
  };

  /** A worker-heavy process: the worker module serving only the imports queue. */
  const startHeavy = async () => {
    const { WorkerModule } = await import('../src/worker.module.js');
    const module = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    await module.init();
    heavyPublisher ??= new RedisPublisher(REDIS_URL);
    module.get(RealtimeService).attach(heavyPublisher.server);
    await module.get(QueueService).start(servedQueues(['--queues=imports']));
    return module;
  };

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
    await heavy?.get(QueueService).close();
    await heavy?.close();
    await heavyPublisher?.close();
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
      { key: 'activity-snapshot', pattern: '0 * * * *', tz: SCHEDULE_TZ },
      // Decided 23/12/2026: the GAs' Google Sheets of leads
      { key: 'google-sheets', pattern: '*/15 * * * *', tz: SCHEDULE_TZ },
      // Decided 17/12/2026: images no note took within a day
      { key: 'lead-note-images', pattern: '40 * * * *', tz: SCHEDULE_TZ },
      { key: 'lead-purge', pattern: '15 3 * * *', tz: SCHEDULE_TZ },
      { key: 'notification-retention', pattern: '45 2 * * *', tz: SCHEDULE_TZ },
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

  it('G7 stage 5: the maintenance rounds run as jobs in the worker', async () => {
    await expect((await run('maintenance', 'notification-retention')).result).resolves.toEqual({
      notifications: 0,
      noticeKeys: 0,
    });
    await expect((await run('maintenance', 'lead-purge')).result).resolves.toBe(0);
    // The hourly copy of daily active users: no result (BullMQ keeps null), it just must not fail
    await expect((await run('maintenance', 'activity-snapshot')).result).resolves.toBeNull();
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

  it('section 8.2 (G7 stage 5): a job failing on its last attempt leaves one job_failures row without personal data; earlier attempts leave none (TEN-7)', async () => {
    const tenantOf = async (ga: number) =>
      (
        await ownerDb().query<{ tenant_id: string }>(`SELECT tenant_id FROM users WHERE email = $1`, [
          demoEmail(ga, 'fc'),
        ])
      ).rows[0].tenant_id;
    const [ga1, ga2] = [await tenantOf(1), await tenantOf(2)];
    const failures = async () =>
      (
        await ownerDb().query(
          `SELECT queue, job_name, job_id, scheduled, tenant_id, attempts, failures, error_class, message
             FROM job_failures WHERE job_name = 'test-always-fails'`,
        )
      ).rows;
    const queues = worker.get(QueueService);
    let calls = 0;
    queues.process('maintenance', 'test-always-fails', () => {
      calls += 1;
      return Promise.reject(
        new Error(`Lead Nguyễn Văn Bình 0934777999 an.test@example.vn failed on try ${calls}`),
      );
    });
    queue('maintenance');
    await events.get('maintenance')!.waitUntilReady();

    // Section 8.1: maintenance tries a job 3 times, 2 s then 4 s apart
    await queues.add('maintenance', 'test-always-fails', { tenantId: ga1, payload: { phone: '0934777999' } }, 'test-fails-1');
    const job = (await queue('maintenance').getJob('test-fails-1'))!;
    while (calls < 1) await new Promise((resolve) => setTimeout(resolve, 50));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await job.getState()).toBe('delayed');
    expect(await failures()).toEqual([]);

    await expect(job.waitUntilFinished(events.get('maintenance')!, 20_000)).rejects.toThrow(/failed on try 3/);
    // The row is written right after BullMQ moves the job to failed
    for (let wait = 0; wait < 50 && (await failures()).length === 0; wait++)
      await new Promise((resolve) => setTimeout(resolve, 100));
    const rows = await failures();
    expect(rows).toEqual([
      {
        queue: 'maintenance',
        job_name: 'test-always-fails',
        job_id: 'test-fails-1',
        scheduled: false,
        tenant_id: ga1,
        attempts: 3,
        failures: 1,
        error_class: 'Error',
        message: 'Lead <text> <number> <email> failed on try 3',
      },
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/0934777999|Nguyễn|Bình|example\.vn/);

    // TEN-7: no GA reaches the table; only the platform role does
    for (const tenantId of [ga1, ga2])
      await expect(
        app.get(TenantDb).run({ tenantId }, (db) => db.query(`SELECT * FROM job_failures`)),
      ).rejects.toThrow(/permission denied/);
    // A job of another GA never shows under GA-1, and the earlier failed round has its own row
    expect(rows.some((row) => row.tenant_id === ga2)).toBe(false);
    const { rows: unknown } = await ownerDb().query(
      `SELECT job_name, tenant_id, attempts FROM job_failures WHERE queue = 'reminders'`,
    );
    expect(unknown).toEqual([{ job_name: 'not-a-round', tenant_id: null, attempts: 1 }]);
  }, 30_000);

  it('G7 stage 3: a large import is written by worker-heavy (--queues=imports) as job import-<id>, and its uploader sees the progress', async () => {
    // The worker above serves the worker queues only; worker-heavy is a second process
    expect(servedQueues(['--queues=imports'])).toEqual(['imports']);
    heavy = await startHeavy();

    const { id, cookie, api } = await largeImport('09');
    const uploader = await connect(cookie);
    const steps: { done: number; finished: boolean }[] = [];
    const finished = new Promise((resolve) =>
      uploader.on('import.progress', (event: { importId: string; done: number; finished: boolean }) => {
        if (event.importId !== id) return;
        steps.push({ done: event.done, finished: event.finished });
        if (event.finished) resolve(event);
      }),
    );
    expect((await api('post', `/imports/${id}/commit`).expect(200)).body.status).toBe('COMMITTING');

    // The relay (worker) adds the job; worker-heavy writes four batches of agents and the tree
    expect(await finished).toEqual(
      expect.objectContaining({ importId: id, done: 5, total: 5, failedBatches: 0, finished: true }),
    );
    expect(steps.at(-2)).toEqual({ done: 5, finished: false });
    const job = await queue('imports').getJob(importJobId(id));
    expect(await job?.getState()).toBe('completed');
    expect(job?.data).toEqual(expect.objectContaining({ payload: { importId: id, actorId: expect.any(String) } }));
    const detail = await api('get', `/imports/${id}`).expect(200);
    expect(detail.body.status).toBe('COMMITTED');
    expect(detail.body.sheets[0]).toEqual(expect.objectContaining({ found: 2_000, inserted: 2_000 }));
  }, 60_000);

  it('section 8.2: worker-heavy shutting down mid-import puts the job back without spending an attempt; the next one resumes', async () => {
    const { id, cookie, api } = await largeImport('19');
    const uploader = await connect(cookie);
    const firstBatch = new Promise<void>((resolve) =>
      uploader.on('import.progress', (event: { importId: string; done: number }) => {
        if (event.importId === id && event.done >= 1) resolve();
      }),
    );
    await api('post', `/imports/${id}/commit`).expect(200);
    await firstBatch;

    // SIGTERM: the running batch ends, the rest waits in the queue
    await heavy!.get(QueueService).close();
    await heavy!.close();
    heavy = undefined;
    const job = await queue('imports').getJob(importJobId(id));
    expect(await job?.getState()).toBe('waiting');
    expect(job?.attemptsMade).toBe(0);
    const stopped = (await api('get', `/imports/${id}`).expect(200)).body;
    expect(stopped.status).toBe('COMMITTING');
    expect(stopped.progress.done).toBeGreaterThanOrEqual(1);
    expect(stopped.progress.done).toBeLessThan(5);

    const finished = new Promise((resolve) =>
      uploader.on('import.progress', (event: { importId: string; finished: boolean }) => {
        if (event.importId === id && event.finished) resolve(event);
      }),
    );
    heavy = await startHeavy();
    expect(await finished).toEqual(expect.objectContaining({ done: 5, total: 5, failedBatches: 0 }));
    const done = (await api('get', `/imports/${id}`).expect(200)).body;
    expect(done.status).toBe('COMMITTED');
    expect(done.sheets[0]).toEqual(expect.objectContaining({ found: 2_000, inserted: 2_000 }));
    expect(await (await queue('imports').getJob(importJobId(id)))?.getState()).toBe('completed');
  }, 60_000);
});
