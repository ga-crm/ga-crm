import { Injectable, type OnModuleInit } from '@nestjs/common';
import { QueueService } from '../../../core/queue/queue.service.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { importMessage } from '../parsing/import-messages.constants.js';
import {
  deleteStagedRows,
  insertImportErrors,
} from '../shared/import.queries.js';
import { closeStalledImport, stalledImports } from './import-commit.queries.js';
import { ImportCommitService } from './import-commit.service.js';

/** A batched write whose import has not moved for this long was cut off (a restart, a crash). */
const STALLED_MS = 10 * 60_000;

/**
 * Open question I: every five minutes, batched writes that stopped moving are closed. A BullMQ
 * scheduler on the `maintenance` queue runs the sweep in the worker process (section 8). No lease:
 * closing an import is one conditional update, so a second sweep finds nothing left to close.
 */
@Injectable()
export class StalledImportsJob implements OnModuleInit {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly commits: ImportCommitService,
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
  }

  /**
   * Open question I: a batched write that stopped moving (the server restarted mid-way) is closed
   * as it stands. What was written stays; the person is told the rest did not go in.
   */
  async closeStalled(now = new Date()): Promise<number> {
    const stalled = await this.platformDb.run('scheduler', (db) =>
      stalledImports(db, new Date(now.getTime() - STALLED_MS)),
    );
    let closed = 0;
    for (const { id, tenant_id: tenantId } of stalled) {
      // Only knows the writes of this process; the 10 minutes without progress is the real guard
      if (this.commits.isRunning(id)) continue;
      const done = await this.tenantDb.run({ tenantId }, async (db) => {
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
      if (done) closed++;
    }
    return closed;
  }
}
