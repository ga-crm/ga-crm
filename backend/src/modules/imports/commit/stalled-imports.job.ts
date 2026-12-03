import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { pendingPayloadValues } from '../../../core/outbox/outbox.queries.js';
import type { FailedJobInfo } from '../../../core/queue/job-failures.js';
import { QueueService } from '../../../core/queue/queue.service.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { importMessage } from '../parsing/import-messages.constants.js';
import {
  IMPORT_COMMIT_REQUESTED,
  importJobId,
} from '../shared/import.constants.js';
import {
  deleteStagedRows,
  insertImportErrors,
} from '../shared/import.queries.js';
import {
  closeStalledImport,
  deleteCheckpoint,
  stalledImports,
} from './import-commit.queries.js';

/** A batched write whose import has not moved for this long may have been cut off. */
const STALLED_MS = 10 * 60_000;

/**
 * Open question I: every five minutes, batched writes that stopped moving are closed. A BullMQ
 * scheduler on the `maintenance` queue runs the sweep in the worker process (section 8). No lease:
 * closing an import is one conditional update, so a second sweep finds nothing left to close.
 * When the write's job fails on its last attempt, the import is closed the same way at once
 * (G7 stage 5) instead of at the next sweep after ten minutes.
 */
@Injectable()
export class StalledImportsJob implements OnModuleInit {
  private readonly logger = new Logger(StalledImportsJob.name);

  constructor(
    private readonly platformDb: PlatformDb,
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly queues: QueueService,
  ) {}

  /** Every five minutes, run by the worker only; tests call closeStalled() with a fixed clock. */
  onModuleInit(): void {
    this.queues.schedule({
      queue: 'maintenance',
      name: 'stalled-imports',
      cron: '*/5 * * * *',
      run: () => this.closeStalled(),
    });
    this.queues.onFailure('imports', IMPORT_COMMIT_REQUESTED, (job) =>
      this.closeFailed(job).then(() => undefined),
    );
  }

  /**
   * Section 8.2: the write's job failed on its last attempt (or was refused for good), so nothing
   * will write the rest: the import is closed as it stands now, as the sweep would close it ten
   * minutes later. Left alone when the job is somehow still live (run again meanwhile).
   */
  async closeFailed(job: FailedJobInfo): Promise<boolean> {
    const data = job.data as
      { tenantId?: unknown; payload?: { importId?: unknown } } | undefined;
    const tenantId = data?.tenantId;
    const id = data?.payload?.importId;
    if (typeof tenantId !== 'string' || typeof id !== 'string') return false;
    if (!(await this.jobGone(id))) return false;
    return this.close(tenantId, id);
  }

  /**
   * Open question I: a batched write that stopped moving and whose job is gone (it failed for good,
   * or the process died before the job existed) is closed as it stands. What was written stays;
   * the person is told the rest did not go in. A write still on its way to the queue, waiting
   * there or running on worker-heavy is left alone however long it takes (G7 stage 3).
   */
  async closeStalled(now = new Date()): Promise<number> {
    const { stalled, onTheirWay } = await this.platformDb.run(
      'scheduler',
      async (db) => ({
        stalled: await stalledImports(db, new Date(now.getTime() - STALLED_MS)),
        onTheirWay: await pendingPayloadValues(
          db,
          IMPORT_COMMIT_REQUESTED,
          'importId',
        ),
      }),
    );
    let closed = 0;
    for (const { id, tenant_id: tenantId } of stalled) {
      if (onTheirWay.has(id) || !(await this.jobGone(id))) continue;
      if (await this.close(tenantId, id)) closed++;
    }
    return closed;
  }

  /**
   * Closes one write as it stands: what was written stays, the person is told the rest did not go
   * in (`import_interrupted`), staging rows and the checkpoint go. False when it was not writing.
   */
  private close(tenantId: string, id: string): Promise<boolean> {
    return this.tenantDb.run({ tenantId }, async (db) => {
      const item = await closeStalledImport(db, tenantId, id);
      if (!item) return false;
      await insertImportErrors(db, [
        {
          importId: id,
          tenantId,
          sheet: '',
          row: 1,
          code: 'import_interrupted',
          messageVi: importMessage('import_interrupted'),
          severity: 'error',
        },
      ]);
      await deleteStagedRows(db, tenantId, id);
      await deleteCheckpoint(db, tenantId, id);
      await this.audit.record(
        {
          tenantId,
          userId: item.user_id,
          action: AuditAction.Import,
          entity: 'import',
          entityId: id,
          meta: {
            fileName: item.file_name,
            kind: item.kind,
            interrupted: true,
            batches: item.progress?.total ?? 0,
            batchesDone: item.progress?.done ?? 0,
          },
        },
        db,
      );
      return true;
    });
  }

  /** Whether the import's job is over (failed, done or never added); unsure counts as not. */
  private async jobGone(id: string): Promise<boolean> {
    try {
      return !(await this.queues.isLive('imports', importJobId(id)));
    } catch (error) {
      this.logger.warn(
        `Import ${id}: queue state unknown, left open: ${String(error)}`,
      );
      return false;
    }
  }
}
