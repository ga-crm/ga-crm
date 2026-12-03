import type { INestApplication } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import type { Job } from 'bullmq';
import { Redis } from 'ioredis';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import type { FailedJobInfo } from '../../../../core/queue/job-failures.js';
import { QueueService } from '../../../../core/queue/queue.service.js';
import type { QueueName } from '../../../../core/queue/queues.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const REDIS_URL = process.env.REDIS_URL!;
const DAY = 24 * 3600_000;
type Agent = ReturnType<typeof request.agent>;

/**
 * Section 8.2 (G7 stage 5 follow-up): the Platform Admin's console of background jobs that failed
 * for good. Listing and retrying are the Platform Admin's alone and audited; a retry goes through
 * the outbox and the worker's handler retries the real BullMQ job (drainOutbox runs it here). In
 * tests the queues use Redis database 15 (REDIS_URL), which this suite empties before and after.
 */
describe('Platform console of failed jobs (e2e)', () => {
  let app: INestApplication;
  let redis: Redis;
  let platform: Agent;
  let ga1: string;
  let ga2: string;
  const queues: Queue[] = [];

  const signIn = async (email: string, password = PASSWORD) => {
    const agent = request.agent(app.getHttpServer());
    await agent.post(`${API}/auth/sign-in/email`).send({ email, password }).expect(200);
    return agent;
  };
  const tenantOf = async (ga: number) =>
    (await ownerDb().query<{ tenant_id: string }>(`SELECT tenant_id FROM users WHERE email = $1`, [demoEmail(ga, 'fc')]))
      .rows[0].tenant_id;
  /** Writes a row as the worker does when a job fails on its last attempt. */
  const failed = (queue: QueueName, job: Partial<FailedJobInfo> & { name: string }, error: Error, at = new Date()) =>
    app.get(QueueService).failedForGood(queue, { attemptsMade: 1, finishedOn: at.getTime(), ...job }, error, at);
  const rowOf = async (jobId: string) =>
    (await ownerDb().query(`SELECT id::text AS id, retry_status, failures FROM job_failures WHERE job_id = $1`, [jobId]))
      .rows[0] as { id: string; retry_status: string | null; failures: number };
  const retryRows = async () =>
    (await ownerDb().query(`SELECT tenant_id, payload FROM outbox WHERE topic = 'job.retry-requested' ORDER BY id`)).rows;
  const audits = async (action: string) =>
    (
      await ownerDb().query(
        `SELECT tenant_id, user_id, entity_id, meta FROM audit_events WHERE entity = 'job_failure' AND action = $1 ORDER BY id`,
        [action],
      )
    ).rows;
  const list = async (query: Record<string, string | number> = {}) =>
    (await platform.get(`${API}/platform/job-failures`).query(query).expect(200)).body as {
      items: Record<string, unknown>[];
      page: number;
      pageSize: number;
      total: number;
    };
  const itemOf = async (jobId: string) =>
    (await list({ pageSize: 50 })).items.find((item) => item.jobId === jobId) as Record<string, unknown>;

  /** A real job on `queue` that a worker fails for good, recorded as QueueService.start records it. */
  const realFailedJob = async (queue: QueueName, jobId: string, tenantId: string) => {
    const bull = new Queue(queue, { connection: { url: REDIS_URL } });
    queues.push(bull);
    await bull.add('test-retry', { tenantId, payload: { leadId: jobId } }, { jobId, attempts: 1 });
    await failOnce(queue);
    return bull;
  };
  /** Runs one worker until the job fails, records the failure like the worker process, then stops. */
  const failOnce = async (queue: QueueName) => {
    let worker: Worker | undefined;
    const done = new Promise<void>((resolve) => {
      worker = new Worker(
        queue,
        () => Promise.reject(new Error('Lead Nguyễn Văn Bình 0912345678 binh@example.vn could not be saved')),
        { connection: { url: REDIS_URL, maxRetriesPerRequest: null } },
      );
      worker.on('failed', (job: Job | undefined, error: Error) => {
        if (job) void app.get(QueueService).failedForGood(queue, job, error).then(resolve);
      });
    });
    await done;
    await worker!.close();
  };

  beforeAll(async () => {
    redis = new Redis(REDIS_URL);
    await redis.flushdb();
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [ga1, ga2] = [await tenantOf(1), await tenantOf(2)];
    platform = await signIn(process.env.PLATFORM_ADMIN_EMAIL!, process.env.PLATFORM_ADMIN_PASSWORD!);
  });

  afterAll(async () => {
    await Promise.allSettled(queues.map((queue) => queue.close()));
    await stopApp(app);
    await redis.flushdb();
    await redis.quit();
  });

  it('section 8.2: GA roles get 403 on the list and the retry, even for a job of their own GA (TEN-6)', async () => {
    await failed('notifications', { id: 'outbox-own', name: 'notification.requested', data: { tenantId: ga1 } }, new Error('boom'));
    const { id } = await rowOf('outbox-own');
    for (const key of ['head', 'admin']) {
      const user = await signIn(demoEmail(1, key));
      expect((await user.get(`${API}/platform/job-failures`).expect(403)).body.error).toBe('forbidden');
      expect((await user.post(`${API}/platform/job-failures/${id}/retry`).expect(403)).body.error).toBe('forbidden');
    }
    expect(await retryRows()).toEqual([]);
    expect((await rowOf('outbox-own')).retry_status).toBeNull();
    await request(app.getHttpServer()).get(`${API}/platform/job-failures`).expect(401);
  });

  it('section 8.2: lists the latest failures first, filters by queue, pages, names the GA and holds no personal data; each read is audited', async () => {
    const before = (await audits('CROSS_TENANT_READ')).length;
    const base = Date.now() - DAY;
    await failed('notifications', { id: 'outbox-list-1', name: 'notification.requested', data: { tenantId: ga2 } }, new Error('Nguyễn Văn Bình 0912345678 failed'), new Date(base));
    await failed('maintenance', { id: 'repeat:lead-purge', name: 'lead-purge', repeatJobKey: 'lead-purge' }, new Error('boom'), new Date(base + 1000));
    await failed('notifications', { id: 'outbox-list-2', name: 'notification.requested', data: { tenantId: ga1 } }, new Error('boom'), new Date(base + 2000));

    const page = await list({ queue: 'notifications', pageSize: 2 });
    expect(page.total).toBe(3);
    expect(page.items.map((item) => item.jobId)).toEqual(['outbox-own', 'outbox-list-2']);
    const second = await list({ queue: 'notifications', pageSize: 2, page: 2 });
    expect(second.items.map((item) => item.jobId)).toEqual(['outbox-list-1']);
    expect(second.items[0]).toMatchObject({
      queue: 'notifications',
      jobName: 'notification.requested',
      scheduled: false,
      tenant: { id: ga2, name: 'Tổng đại lý khu vực Hồ Chí Minh', gaCode: 'GA-HCM' },
      attempts: 1,
      failures: 1,
      errorClass: 'Error',
      errorCode: null,
      message: '<text> <number> failed',
      canRetry: true,
      retryRefusal: null,
      retry: null,
    });
    expect(Object.keys(second.items[0].tenant as object).sort()).toEqual(['gaCode', 'id', 'name']);
    expect(JSON.stringify([page, second])).not.toMatch(/0912345678|Nguyễn|Bình/);

    const scheduled = (await list({ queue: 'maintenance' })).items;
    expect(scheduled).toEqual([
      expect.objectContaining({ jobId: 'lead-purge', scheduled: true, tenant: null, canRetry: false, retryRefusal: 'job_scheduled_round' }),
    ]);
    expect((await list()).total).toBe(4);
    expect((await platform.get(`${API}/platform/job-failures`).query({ queue: 'nope' }).expect(400)).body.error).toBe('invalid_input');

    // TEN-6: every read is a cross-tenant read in the platform's chain, without personal data
    const reads = (await audits('CROSS_TENANT_READ')).slice(before);
    expect(reads).toHaveLength(4);
    expect(reads[0]).toMatchObject({ tenant_id: null, meta: { queue: 'notifications', page: 1, rows: 2 } });
    expect(reads.every((read) => read.user_id)).toBe(true);
  });

  it('section 8.2: a retry leaves one outbox row; the worker retries the real failed job, which may fail again and be retried again; both are audited', async () => {
    const bull = await realFailedJob('notifications', 'outbox-real-1', ga1);
    const { id } = await rowOf('outbox-real-1');
    expect(await (await bull.getJob('outbox-real-1'))!.getState()).toBe('failed');
    const fresh = await itemOf('outbox-real-1');
    expect(fresh).toMatchObject({ tenant: { id: ga1, gaCode: 'GA-HN' }, canRetry: true, message: 'Lead <text> <number> <email> could not be saved' });
    expect(JSON.stringify(fresh)).not.toMatch(/0912345678|Nguyễn|Bình|example\.vn|leadId/);

    await platform.post(`${API}/platform/job-failures/${id}/retry`).expect(202);
    // One outbox row of GA-1, ids and a time only; nothing reaches Redis until the worker relays it
    const rows = await retryRows();
    expect(rows).toEqual([{ tenant_id: ga1, payload: { failureId: id, requestedAt: expect.any(String) } }]);
    expect(await (await bull.getJob('outbox-real-1'))!.getState()).toBe('failed');
    expect(await itemOf('outbox-real-1')).toMatchObject({
      canRetry: false,
      retryRefusal: 'job_already_retried',
      retry: { status: 'PENDING', doneAt: null },
    });
    // One retry at a time
    expect((await platform.post(`${API}/platform/job-failures/${id}/retry`).expect(409)).body.error).toBe('job_already_retried');
    expect(await retryRows()).toHaveLength(1);

    await drainOutbox(app);
    const job = (await bull.getJob('outbox-real-1'))!;
    expect(await job.getState()).toBe('waiting');
    expect(job.attemptsMade).toBe(0);
    expect(job.data).toEqual({ tenantId: ga1, payload: { leadId: 'outbox-real-1' } });
    expect((await rowOf('outbox-real-1')).retry_status).toBe('RETRIED');
    expect(await itemOf('outbox-real-1')).toMatchObject({ canRetry: false, retryRefusal: 'job_already_retried', retry: { status: 'RETRIED' } });
    // The handler run twice (the job retried by BullMQ) changes nothing
    await app.get(QueueService).retryFailed('notifications', 'outbox-real-1');
    expect(await job.getState()).toBe('waiting');

    // The job runs again and fails for good again: retryable again, once more through the worker
    await failOnce('notifications');
    expect(await rowOf('outbox-real-1')).toMatchObject({ failures: 2 });
    expect(await itemOf('outbox-real-1')).toMatchObject({ canRetry: true, retry: { status: 'FAILED_AGAIN' } });
    await platform.post(`${API}/platform/job-failures/${id}/retry`).expect(202);
    await drainOutbox(app);
    expect(await (await bull.getJob('outbox-real-1'))!.getState()).toBe('waiting');
    expect((await rowOf('outbox-real-1')).retry_status).toBe('RETRIED');

    // AUD-3: each retry is audited in the platform's chain with the queue and job name only
    expect(await audits('UPDATE')).toEqual([
      expect.objectContaining({ tenant_id: null, entity_id: id, meta: { retry: true, queue: 'notifications', jobName: 'test-retry' } }),
      expect.objectContaining({ tenant_id: null, entity_id: id }),
    ]);
  });

  it('section 8.2: a job Redis no longer holds is recorded GONE by the worker and shown as such', async () => {
    await failed('notifications', { id: 'outbox-gone', name: 'notification.requested', data: { tenantId: ga2 } }, new Error('boom'));
    const { id } = await rowOf('outbox-gone');
    await platform.post(`${API}/platform/job-failures/${id}/retry`).expect(202);
    await drainOutbox(app);
    expect((await rowOf('outbox-gone')).retry_status).toBe('GONE');
    expect(await itemOf('outbox-gone')).toMatchObject({
      canRetry: false,
      retryRefusal: 'job_gone',
      retry: { status: 'GONE', doneAt: expect.any(String) },
    });
    expect((await platform.post(`${API}/platform/job-failures/${id}/retry`).expect(409)).body.error).toBe('job_gone');
  });

  it("section 8.2: 409 for a scheduler's round, a failure past Redis's 7 days and a job without a GA; 404 for no such row; nothing is queued", async () => {
    const outboxBefore = (await retryRows()).length;
    const auditsBefore = (await audits('UPDATE')).length;
    const { id: round } = await rowOf('lead-purge');
    expect((await platform.post(`${API}/platform/job-failures/${round}/retry`).expect(409)).body.error).toBe('job_scheduled_round');

    await failed('notifications', { id: 'outbox-old', name: 'notification.requested', data: { tenantId: ga1 } }, new Error('boom'), new Date(Date.now() - 8 * DAY));
    const { id: old } = await rowOf('outbox-old');
    expect((await platform.post(`${API}/platform/job-failures/${old}/retry`).expect(409)).body.error).toBe('job_gone');
    expect(await itemOf('outbox-old')).toMatchObject({ canRetry: false, retryRefusal: 'job_gone' });

    await failed('reminders', { id: 'odd-1', name: 'not-a-round', data: {} }, new Error('boom'));
    const { id: odd } = await rowOf('odd-1');
    expect((await platform.post(`${API}/platform/job-failures/${odd}/retry`).expect(409)).body.error).toBe('job_not_retryable');

    // A batched import whose job failed for good is already closed, so it is not run again (03/12/2026)
    await failed('imports', { id: 'import-x', name: 'import.commit-requested', data: { tenantId: ga1 } }, new Error('boom'));
    const { id: imp } = await rowOf('import-x');
    expect((await platform.post(`${API}/platform/job-failures/${imp}/retry`).expect(409)).body.error).toBe('job_not_retryable');
    expect(await itemOf('import-x')).toMatchObject({ canRetry: false, retryRefusal: 'job_not_retryable' });

    for (const missing of ['999999', 'abc', '0'])
      expect((await platform.post(`${API}/platform/job-failures/${missing}/retry`).expect(404)).body.error).toBe('not_found');
    expect(await retryRows()).toHaveLength(outboxBefore);
    expect(await audits('UPDATE')).toHaveLength(auditsBefore);
  });
});
