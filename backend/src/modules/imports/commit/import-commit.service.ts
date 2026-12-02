import {
  HttpStatus,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ApiException, ErrorCode, forbidden } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { ImportPlanningService } from '../planning/import-planning.service.js';
import { ImportHistoryService } from '../sessions/import-history.service.js';
import { owned, permissionFor, scopeOf } from '../shared/import.access.js';
import { BATCH_THRESHOLD } from '../shared/import.constants.js';
import { ImportStatus } from '../shared/import.entities.js';
import { updateImport } from '../shared/import.queries.js';
import type { WriteState } from './import-commit.rules.js';
import { ImportBatchesService } from './import-batches.service.js';
import { ImportFinishService } from './import-finish.service.js';
import { WriteStepsService } from './write-steps.service.js';

/** IMP-3 step 5: confirming an import writes it, at once or in batches. */
@Injectable()
export class ImportCommitService implements OnModuleDestroy {
  private readonly logger = new Logger(ImportCommitService.name);
  /** Batched writes running on this instance, by import id. */
  private readonly running = new Map<string, Promise<void>>();

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly planning: ImportPlanningService,
    private readonly writeSteps: WriteStepsService,
    private readonly finishing: ImportFinishService,
    private readonly batches: ImportBatchesService,
    private readonly history: ImportHistoryService,
  ) {}

  async onModuleDestroy(): Promise<void> {
    // Let batched writes on this instance finish their current step rather than cut them mid-way
    await Promise.allSettled(this.running.values());
  }

  /**
   * IMP-3 step 5. Open question I: a file under 2,000 rows is written in one transaction, all or
   * nothing. A larger one is claimed here and written in the background, batch by batch.
   */
  async commit(actor: Actor, id: string) {
    const scope = scopeOf(actor);
    const now = new Date();
    const batched = await this.tenantDb.run(scope, async (db) => {
      // Locked and checked, so a double click or a retry cannot apply the file twice
      const claimed = await owned(actor, id, db, true);
      if (!actor.permissions.includes(permissionFor(claimed.kind)))
        throw forbidden();
      if (claimed.status !== ImportStatus.Validated)
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.ImportNotValidated,
        );
      const rows = claimed.sheets.reduce((sum, sheet) => sum + sheet.found, 0);
      if (rows >= BATCH_THRESHOLD) {
        await updateImport(db, scope.tenantId, claimed.id, {
          status: ImportStatus.Committing,
          committedAt: now,
          progress: { done: 0, total: 0, failedBatches: 0, failedRows: 0 },
        });
        return true;
      }
      await updateImport(db, scope.tenantId, claimed.id, {
        status: ImportStatus.Committed,
        committedAt: now,
      });
      const planned = await this.planning.plan(actor, claimed, db);
      const write: WriteState = { cycles: 0, failed: new Set() };
      for (const step of this.writeSteps.steps(
        actor,
        claimed,
        planned,
        now,
        write,
        false,
      ))
        await step.run(db);
      await this.finishing.finish(actor, claimed, planned, write, db);
      return false;
    });
    if (batched) {
      const run = this.batches
        .writeInBatches(actor, id, now)
        .catch((error: unknown) =>
          this.logger.error(`Batched import ${id} stopped: ${String(error)}`),
        )
        .finally(() => this.running.delete(id));
      this.running.set(id, run);
    }
    return this.history.detail(actor, id);
  }

  /** Tests wait for a batched write started by `commit`. */
  async waitForCommit(id: string): Promise<void> {
    await this.running.get(id);
  }

  /** Whether this instance is writing the import right now (the stalled sweep leaves it alone). */
  isRunning(id: string): boolean {
    return this.running.has(id);
  }
}
