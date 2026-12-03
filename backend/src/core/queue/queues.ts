/**
 * The BullMQ queues of docs/thiet-ke-he-thong.md section 8.1 that the code uses: the process
 * that serves each one, how many jobs one worker runs at once, and how often a job added to it is
 * tried. A scheduled round is tried once whatever its queue: the next round makes up for it.
 * A queue is added here when the first job needs it.
 */
export const QUEUES = {
  /**
   * The outbox relay (section 5.4), on a queue of its own so it never waits behind other jobs.
   * Not in section 8.1, which runs the relay outside BullMQ; see section 13.1.
   */
  outbox: { process: 'worker', concurrency: 1, attempts: 1 },
  /**
   * Notifications: those the requests leave in the outbox, and those made in the background
   * (unread chat messages), pushed to the browser.
   */
  notifications: { process: 'worker', concurrency: 20, attempts: 5 },
  /** The reminder round: tasks, appointments, contact deadlines, the morning round. */
  reminders: { process: 'worker', concurrency: 1, attempts: 1 },
  /** What the assistant does on its own. One at a time until provider limits are measured. */
  ai: { process: 'worker', concurrency: 1, attempts: 3 },
  /**
   * Clean-up and housekeeping: batched imports that stopped moving, outbox rows relayed a week
   * ago, old notifications and de-duplication keys, the lead bin (LEAD-40), the hourly copy of
   * daily active users. The care signals of section 8.1's `signals` queue stay in the morning
   * reminder round, which tells them at each GA's hour (G7 stage 5).
   */
  maintenance: { process: 'worker', concurrency: 1, attempts: 3 },
  /**
   * Large import files written batch by batch (open question I), on the worker-heavy process so a
   * long write never delays a reminder or a notification. A retry resumes after the last batch.
   */
  imports: { process: 'worker-heavy', concurrency: 2, attempts: 3 },
} as const satisfies Record<string, QueueSpec>;

export interface QueueSpec {
  /** `worker` serves it by default; `worker-heavy` only when named with --queues. */
  process: 'worker' | 'worker-heavy';
  concurrency: number;
  attempts: number;
}

export type QueueName = keyof typeof QUEUES;

/** Section 8.2: every cron is read in Vietnam time. */
export const SCHEDULE_TZ = 'Asia/Ho_Chi_Minh';

/** Whether this release knows a queue of that name (a row may name one since removed). */
export const isQueue = (name: string): name is QueueName =>
  Object.hasOwn(QUEUES, name);

/**
 * The queues a worker process serves: those named by `--queues=a,b`; when none is named, every
 * queue of the `worker` process, or in development every queue at all, so one `npm run dev:worker`
 * also writes large imports. An unknown name stops the process rather than being ignored.
 */
export function servedQueues(
  argv: readonly string[],
  nodeEnv = 'production',
): QueueName[] {
  const arg = argv.find((item) => item.startsWith('--queues='));
  if (!arg)
    return (Object.keys(QUEUES) as QueueName[]).filter(
      (name) => nodeEnv === 'development' || QUEUES[name].process === 'worker',
    );
  const names = arg
    .slice('--queues='.length)
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  const unknown = names.filter((name) => !isQueue(name));
  if (names.length === 0 || unknown.length > 0)
    throw new Error(
      `--queues: unknown queue ${unknown.join(', ') || '(none named)'}; known: ${Object.keys(QUEUES).join(', ')}`,
    );
  return names.filter(isQueue);
}

/**
 * Section 7: BullMQ has its own Redis, with `noeviction` and AOF, because a lost key is a lost
 * job. QUEUE_REDIS_URL names it; in development and tests the cache Redis (REDIS_URL) stands in.
 */
export function queueRedisUrl(env: {
  NODE_ENV: string;
  QUEUE_REDIS_URL?: string;
  REDIS_URL?: string;
}): string {
  const url =
    env.QUEUE_REDIS_URL ??
    (env.NODE_ENV === 'production' ? undefined : env.REDIS_URL);
  if (url) return url;
  throw new Error(
    env.NODE_ENV === 'production'
      ? 'QUEUE_REDIS_URL is required in production: a Redis / Valkey of its own with maxmemory-policy noeviction.'
      : 'QUEUE_REDIS_URL or REDIS_URL must be set to run background jobs.',
  );
}
