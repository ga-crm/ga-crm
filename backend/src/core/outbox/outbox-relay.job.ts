import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { QueueService } from '../queue/queue.service.js';
import { PlatformDb } from '../tenancy/platform-db.js';
import { OutboxTopics } from './outbox-topics.service.js';
import {
  claimPending,
  deleteRelayedBefore,
  type OutboxMessageData,
} from './outbox.queries.js';

/** The fixed BullMQ job id of an outbox row, so relaying it twice adds one job (section 5.5). */
export const outboxJobId = (id: string): string => `outbox-${id}`;

/** Rows per relay transaction (section 5.4). */
const BATCH = 200;
/** Batches per run, so one run stays short and the next tick carries on. */
const MAX_BATCHES = 10;
/** Section 8.1 maintenance: relayed rows are kept a week for a look, then deleted. */
const KEEP_MS = 7 * 24 * 3600_000;
const DELETE_CHUNK = 5_000;
/** A relay transaction never waits longer than this for the queue Redis. */
const PUBLISH_TIMEOUT_MS = 10_000;

/**
 * Section 5.4: the relay of the transactional outbox. Every second, in the worker, it takes the
 * waiting rows of the declared topics (FOR UPDATE SKIP LOCKED), adds one BullMQ job per row with
 * `jobId = 'outbox-' + id` on the topic's queue (BullMQ 6 refuses a ':' in a custom id), and marks
 * them relayed in the same transaction: if Redis fails the transaction rolls back and the rows wait
 * for the next tick. A BullMQ Job Scheduler (`every`) starts it, so one run happens per tick however
 * many workers there are. Nightly, rows relayed more than 7 days ago are deleted.
 */
@Injectable()
export class OutboxRelayJob implements OnModuleInit {
  private readonly logger = new Logger(OutboxRelayJob.name);

  constructor(
    private readonly platformDb: PlatformDb,
    private readonly topics: OutboxTopics,
    private readonly queues: QueueService,
  ) {}

  /** Run by the worker only; tests drain the outbox with backend/test/support/outbox.ts. */
  onModuleInit(): void {
    this.queues.schedule({
      queue: 'outbox',
      name: 'outbox-relay',
      every: 1_000,
      run: () => this.relay(),
    });
    this.queues.schedule({
      queue: 'maintenance',
      name: 'outbox-cleanup',
      cron: '30 2 * * *',
      run: () => this.cleanup(),
    });
  }

  /**
   * Relays what is waiting; returns how many rows went. `publish` adds the job (the default);
   * the test helper passes its own to run the handlers in the test's process.
   */
  async relay(
    publish: (message: OutboxMessageData) => Promise<void> = (message) =>
      this.queues.add(
        this.topics.queueOf(message.topic),
        message.topic,
        { ...message },
        outboxJobId(message.id),
      ),
  ): Promise<number> {
    const topics = this.topics.topics();
    if (topics.length === 0) return 0;
    let relayed = 0;
    for (let round = 0; round < MAX_BATCHES; round++) {
      const count = await this.platformDb.run('outbox-relay', async (db) => {
        const batch = await claimPending(db, topics, BATCH);
        // Section 5.4: the one transaction allowed to wait on Redis; it only touches outbox
        await withTimeout(
          (async () => {
            for (const message of batch) await publish(message);
          })(),
          PUBLISH_TIMEOUT_MS,
        );
        return batch.length;
      });
      relayed += count;
      if (count < BATCH) break;
    }
    return relayed;
  }

  /** Deletes rows relayed more than 7 days ago, a chunk at a time; returns how many. */
  async cleanup(now = new Date()): Promise<number> {
    const before = new Date(now.getTime() - KEEP_MS);
    let deleted = 0;
    for (;;) {
      const count = await this.platformDb.run('outbox-relay', (db) =>
        deleteRelayedBefore(db, before, DELETE_CHUNK),
      );
      deleted += count;
      if (count < DELETE_CHUNK) break;
    }
    if (deleted > 0) this.logger.log(`Deleted ${deleted} relayed outbox rows`);
    return deleted;
  }
}

/** Rejects when `work` takes longer than `ms`, so the transaction rolls back instead of hanging. */
async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Outbox relay: queue did not answer in ${ms} ms`)),
      ms,
    );
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
