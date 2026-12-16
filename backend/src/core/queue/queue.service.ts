import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, UnrecoverableError, WaitingError, Worker } from 'bullmq';
import type { Job, JobState, KeepJobs, RedisOptions } from 'bullmq';
import type { Env } from '../../config/env.validation.js';
import { PlatformDb } from '../tenancy/platform-db.js';
import { jobFailureOf } from './job-failures.js';
import type { FailedJobInfo } from './job-failures.js';
import { recordJobFailure } from './job-failures.queries.js';
import { QUEUES, SCHEDULE_TZ, isQueue, queueRedisUrl } from './queues.js';
import type { QueueName } from './queues.js';

/** What a running job may ask of the worker that runs it. */
export interface JobControl {
  /** True once the worker is shutting down (SIGTERM): a long job stops at its next checkpoint. */
  stopping(): boolean;
  /**
   * Puts the job back in its queue without spending an attempt, for the next worker to resume
   * (section 8.2: the grace period covers one batch, not a whole import). Always throws.
   */
  putBack(): Promise<never>;
}

/** Runs one job; what it returns is kept as the job's result. */
export type JobHandler = (job: Job, control: JobControl) => Promise<unknown>;

/**
 * Told when a job of one name failed on its last attempt, after `job_failures` has its row, so the
 * module that owns the job can settle what the job left half done at once (section 8.2).
 */
export type FailureHook = (job: FailedJobInfo) => Promise<void>;

/** States in which a job is still going to run: waiting, running, or between attempts. */
const LIVE_STATES: ReadonlySet<JobState | 'unknown'> = new Set([
  'waiting',
  'active',
  'delayed',
  'prioritized',
  'waiting-children',
]);
/** States of a job that was run again: going to run, or done since. */
const RERUN_STATES: ReadonlySet<JobState | 'unknown'> = new Set([
  ...LIVE_STATES,
  'completed',
]);
/** How long a question to the queue Redis may take before the caller gives up. */
const ASK_TIMEOUT_MS = 5_000;

/** A recurring job: section 8.2 Job Schedulers, cron in Vietnam time or a fixed interval. */
export type Schedule = {
  queue: QueueName;
  /** The job's name, which is also the scheduler's id: one scheduler per name. */
  name: string;
  run: () => Promise<unknown>;
} & (
  | {
      /** Five fields (minute hour day month weekday), read in SCHEDULE_TZ. */
      cron: string;
      every?: never;
    }
  | {
      /** Milliseconds between runs, for what must run more often than once a minute (the relay). */
      every: number;
      cron?: never;
    }
);

/** What a job carries: ids and small values only, never personal data (section 8.2). */
export type JobData = Record<string, unknown>;

/** Finished jobs kept for a look in Redis; failures longer. Job data holds ids only (section 8.2). */
const KEEP_DONE: KeepJobs = { count: 200, age: 24 * 3600 };
const KEEP_FAILED: KeepJobs = { count: 1000, age: 7 * 24 * 3600 };
/**
 * How long Redis keeps a failed job (at most; a queue keeps its last 1,000), so a failure older
 * than this cannot be run again from the console.
 */
export const FAILED_JOBS_KEPT_MS = KEEP_FAILED.age! * 1000;

/** What `retryFailed` did: the job is back in its queue, or Redis no longer holds it. */
export type RetryOutcome = 'RETRIED' | 'GONE';

/**
 * BullMQ for every process (docs/thiet-ke-he-thong.md section 8). Modules declare their
 * processors and schedulers when they start (`schedule`, `process`): a declaration only records
 * a handler. Nothing touches Redis until a worker process calls `start` (src/worker.ts), so the
 * API and the tests never run a scheduler or a processor; tests call the job's own round instead.
 * A job whose last attempt fails is recorded in `job_failures` (`failedForGood`).
 */
@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly handlers = new Map<QueueName, Map<string, JobHandler>>();
  private readonly failureHooks = new Map<string, FailureHook[]>();
  /** Failures being recorded, so a shutdown waits for them before the database closes. */
  private readonly recording = new Set<Promise<void>>();
  private readonly schedules: {
    queue: QueueName;
    name: string;
    repeat: { every: number } | { pattern: string; tz: string };
  }[] = [];
  private readonly queues = new Map<QueueName, Queue>();
  private readonly workers: Worker[] = [];
  private serving = false;
  private stopping = false;
  private closing?: Promise<void>;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly platformDb: PlatformDb,
  ) {}

  /** Declares a recurring job; the worker serving its queue keeps the scheduler in Redis. */
  schedule(item: Schedule): void {
    this.process(item.queue, item.name, () => item.run());
    this.schedules.push({
      queue: item.queue,
      name: item.name,
      repeat:
        item.cron === undefined
          ? { every: item.every }
          : { pattern: item.cron, tz: SCHEDULE_TZ },
    });
  }

  /** Declares the processor of the jobs of one name on a queue. */
  process(queue: QueueName, name: string, handler: JobHandler): void {
    const byName = this.handlers.get(queue) ?? new Map<string, JobHandler>();
    if (byName.has(name))
      throw new Error(`Queue ${queue}: job ${name} is declared twice`);
    byName.set(name, handler);
    this.handlers.set(queue, byName);
  }

  /**
   * Declares what to do when a job of this name fails on its last attempt. Core knows no module,
   * so the module that owns the job registers it when it starts, as it declares its processor.
   */
  onFailure(queue: QueueName, name: string, hook: FailureHook): void {
    const key = `${queue}/${name}`;
    this.failureHooks.set(key, [...(this.failureHooks.get(key) ?? []), hook]);
  }

  /**
   * Section 8.2: a job failed on its last attempt (or for good with UnrecoverableError). Writes one
   * row in `job_failures`, without personal data, then runs the job's failure hooks. A job BullMQ
   * will try again is ignored. The worker calls it on every failure; tests call it with a job of
   * their own. Never throws: a failure that cannot be recorded is logged.
   */
  async failedForGood(
    queue: QueueName,
    job: FailedJobInfo,
    error: unknown,
    now = new Date(),
  ): Promise<void> {
    const failure = jobFailureOf(queue, job, error);
    if (!failure) return;
    try {
      await this.platformDb.run('job-failures', (db) =>
        recordJobFailure(db, failure, now),
      );
    } catch (failed) {
      this.logger.error(
        `Job ${queue}/${failure.jobName} failed for good and was not recorded: ${String(failed)}`,
      );
    }
    for (const hook of this.failureHooks.get(`${queue}/${job.name}`) ?? [])
      await hook(job).catch((failed: unknown) =>
        this.logger.error(
          `Job ${queue}/${failure.jobName}: failure hook failed: ${String(failed)}`,
        ),
      );
  }

  /**
   * Adds a job. Its data carries ids only; a fixed `jobId` makes adding it again harmless
   * (section 2.2, rule 3).
   */
  async add(
    queue: QueueName,
    name: string,
    data: JobData,
    jobId?: string,
  ): Promise<void> {
    await this.queue(queue).add(name, data, {
      jobId,
      attempts: QUEUES[queue].attempts,
      backoff: { type: 'exponential', delay: 2_000 },
      removeOnComplete: KEEP_DONE,
      removeOnFail: KEEP_FAILED,
    });
  }

  /**
   * Whether the job of this id is still going to run: waiting, running, or between attempts.
   * Fails when the queue Redis does not answer within a few seconds, so the caller can tell
   * "gone" from "cannot know".
   */
  async isLive(queue: QueueName, jobId: string): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new Error(`Queue ${queue}: no answer in ${ASK_TIMEOUT_MS} ms`),
          ),
        ASK_TIMEOUT_MS,
      );
    });
    const asked = this.queue(queue).getJobState(jobId);
    // A late failure after the timeout has nobody waiting for it
    asked.catch(() => undefined);
    try {
      const state = await Promise.race([asked, timeout]);
      return LIVE_STATES.has(state);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Section 8.2: runs a job that failed for good again, with a fresh set of attempts. Idempotent: a
   * job already back in its queue (a retry that ran before) or done since counts as retried; a job
   * Redis no longer holds (kept 7 days / 1,000 per queue), or of a queue this release does not
   * know, is GONE. Its data is untouched, so it does what it did the first time.
   */
  async retryFailed(queue: string, jobId: string): Promise<RetryOutcome> {
    if (!isQueue(queue)) return 'GONE';
    const job = await this.queue(queue).getJob(jobId);
    if (!job) return 'GONE';
    const state = await job.getState();
    if (state === 'failed') {
      try {
        await job.retry('failed', {
          resetAttemptsMade: true,
          resetAttemptsStarted: true,
        });
        return 'RETRIED';
      } catch (error) {
        // Another run of this request moved it first
        if (!RERUN_STATES.has(await job.getState())) throw error;
        return 'RETRIED';
      }
    }
    return RERUN_STATES.has(state) ? 'RETRIED' : 'GONE';
  }

  /**
   * Worker process only: writes the declared schedulers of the served queues to Redis (and drops
   * the ones no longer declared), then starts one BullMQ worker per queue that has processors.
   */
  async start(served: QueueName[]): Promise<void> {
    this.serving = true;
    for (const name of served) {
      await this.syncSchedulers(name);
      if (!this.handlers.has(name)) continue;
      const worker = new Worker(
        name,
        (job, token) => this.dispatch(name, job, token),
        {
          connection: this.connection('worker'),
          concurrency: QUEUES[name].concurrency,
        },
      );
      worker.on('failed', (job, error) => {
        this.logger.warn(
          `Job ${name}/${job?.name ?? '?'} failed: ${error.message}`,
        );
        if (!job) return;
        const recorded = this.failedForGood(name, job, error);
        this.recording.add(recorded);
        void recorded.finally(() => this.recording.delete(recorded));
      });
      worker.on('error', (error) =>
        this.logger.warn(`Queue ${name}: ${error.message}`),
      );
      this.workers.push(worker);
      const jobs = [...this.handlers.get(name)!.keys()].join(', ');
      this.logger.log(`Serving queue ${name} (${jobs})`);
    }
  }

  /** Section 8.2: on SIGTERM, running jobs finish before the connections close. Safe to call twice. */
  close(): Promise<void> {
    this.closing ??= (async () => {
      this.stopping = true;
      await Promise.allSettled(this.workers.map((worker) => worker.close()));
      await Promise.allSettled([...this.recording]);
      await Promise.allSettled(
        [...this.queues.values()].map((queue) => queue.close()),
      );
    })();
    return this.closing;
  }

  onModuleDestroy(): Promise<void> {
    return this.close();
  }

  private dispatch(
    queue: QueueName,
    job: Job,
    token: string | undefined,
  ): Promise<unknown> {
    const handler = this.handlers.get(queue)?.get(job.name);
    // Another release declared it, or it was removed: retrying would never help
    if (!handler)
      throw new UnrecoverableError(
        `Queue ${queue}: no processor for ${job.name}`,
      );
    return handler(job, {
      stopping: () => this.stopping,
      putBack: async () => {
        // Back to waiting with its attempts untouched; BullMQ then ignores the error below
        await job.moveToWait(token);
        throw new WaitingError();
      },
    });
  }

  private async syncSchedulers(name: QueueName): Promise<void> {
    const queue = this.queue(name);
    const wanted = this.schedules.filter((item) => item.queue === name);
    for (const item of wanted)
      await queue.upsertJobScheduler(item.name, item.repeat, {
        name: item.name,
        data: {},
        opts: {
          attempts: 1,
          removeOnComplete: KEEP_DONE,
          removeOnFail: KEEP_FAILED,
        },
      });
    for (const old of await queue.getJobSchedulers())
      if (!wanted.some((item) => item.name === old.key)) {
        await queue.removeJobScheduler(old.key);
        this.logger.log(
          `Removed scheduler ${name}/${old.key}: no longer declared`,
        );
      }
  }

  /**
   * Decided 17/12/2026: the jobs in each queue by state, for the monitoring page. Read from Redis,
   * so one process reports them for every queue.
   */
  async jobCounts(): Promise<
    { queue: QueueName; counts: Record<string, number> }[]
  > {
    return Promise.all(
      (Object.keys(QUEUES) as QueueName[]).map(async (name) => ({
        queue: name,
        counts: await this.queue(name).getJobCounts(
          'wait',
          'active',
          'delayed',
          'failed',
        ),
      })),
    );
  }

  private queue(name: QueueName): Queue {
    let queue = this.queues.get(name);
    if (!queue) {
      queue = new Queue(name, {
        connection: this.connection(this.serving ? 'worker' : 'producer'),
      });
      queue.on('error', (error) =>
        this.logger.warn(`Queue ${name}: ${error.message}`),
      );
      this.queues.set(name, queue);
    }
    return queue;
  }

  /**
   * Section 7: a worker waits for Redis however long it is gone; a producer in the API fails at
   * once instead of holding a request while commands queue up.
   */
  private connection(kind: 'worker' | 'producer'): RedisOptions {
    const url = queueRedisUrl({
      NODE_ENV: this.config.get('NODE_ENV', { infer: true }),
      QUEUE_REDIS_URL: this.config.get('QUEUE_REDIS_URL', { infer: true }),
      REDIS_URL: this.config.get('REDIS_URL', { infer: true }),
    });
    return kind === 'worker'
      ? {
          url,
          maxRetriesPerRequest: null,
          connectionName: 'ga-crm-queue-worker',
        }
      : { url, enableOfflineQueue: false, connectionName: 'ga-crm-queue' };
  }
}
