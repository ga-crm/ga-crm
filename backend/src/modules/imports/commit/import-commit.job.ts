import { Injectable, type OnModuleInit } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import { ApiException } from '../../../common/errors.js';
import { OutboxTopics } from '../../../core/outbox/outbox-topics.service.js';
import type { JobControl } from '../../../core/queue/queue.service.js';
import { SessionsService } from '../../auth/auth.api.js';
import {
  IMPORT_COMMIT_REQUESTED,
  importJobId,
} from '../shared/import.constants.js';
import { ImportBatchesService } from './import-batches.service.js';
import type { BatchRun } from './import-batches.service.js';

/** What the request leaves in the outbox: ids only (section 8.2). */
interface CommitRequested {
  importId: string;
  actorId: string;
}

/**
 * Open question I + G7 stage 3: the batched write of a large import, as a job on the `imports`
 * queue of the worker-heavy process (`node dist/worker.js --queues=imports`). The request that
 * confirms the file leaves an outbox row; the relay adds the job as `import-<id>`, the id the
 * stalled sweep asks about. Three attempts, each resuming after the last committed batch. Tests run
 * it where they stand with drainOutbox (backend/test/support/outbox.ts).
 */
@Injectable()
export class ImportCommitJob implements OnModuleInit {
  constructor(
    private readonly topics: OutboxTopics,
    private readonly sessions: SessionsService,
    private readonly batches: ImportBatchesService,
  ) {}

  onModuleInit(): void {
    this.topics.consume(
      IMPORT_COMMIT_REQUESTED,
      'imports',
      (message, control) =>
        this.run(message.payload as unknown as CommitRequested, control),
      {
        jobId: (message) =>
          importJobId(
            String((message.payload as { importId: string }).importId),
          ),
      },
    );
  }

  /**
   * Section 8.2: the uploader is read again and must still be able to act (active, GA active) and
   * hold the right to import this kind; otherwise the job fails for good and the stalled sweep
   * closes the import. A worker shutting down puts the job back after the current batch.
   */
  async run(
    { importId, actorId }: CommitRequested,
    control?: JobControl,
  ): Promise<BatchRun> {
    const actor = await this.sessions.loadActor(actorId);
    if (!actor)
      throw new UnrecoverableError(
        `Import ${importId}: the uploader can no longer act`,
      );
    let outcome: BatchRun;
    try {
      outcome = await this.batches.writeInBatches(
        actor,
        importId,
        () => control?.stopping() ?? false,
      );
    } catch (error) {
      // Not found or forbidden: no later attempt can change that
      if (error instanceof ApiException)
        throw new UnrecoverableError(
          `Import ${importId}: refused (${error.getStatus()})`,
        );
      throw error;
    }
    if (outcome === 'paused' && control) await control.putBack();
    return outcome;
  }
}
