import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode, forbidden } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { enqueue } from '../../../core/persistence/outbox.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { ImportPlanningService } from '../planning/import-planning.service.js';
import { ImportHistoryService } from '../sessions/import-history.service.js';
import type { EntityManager } from 'typeorm';
import { owned, permissionFor, scopeOf } from '../shared/import.access.js';
import { needsReview } from '../shared/import-review.rules.js';
import {
  BATCH_THRESHOLD,
  IMPORT_COMMIT_REQUESTED,
} from '../shared/import.constants.js';
import { ImportStatus } from '../shared/import.entities.js';
import type { Import } from '../shared/import.entities.js';
import { updateImport } from '../shared/import.queries.js';
import type { WriteState } from './import-commit.rules.js';
import { ImportFinishService } from './import-finish.service.js';
import { WriteStepsService } from './write-steps.service.js';

/** IMP-3 step 5: confirming an import writes it, at once or in batches. */
@Injectable()
export class ImportCommitService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly planning: ImportPlanningService,
    private readonly writeSteps: WriteStepsService,
    private readonly finishing: ImportFinishService,
    private readonly history: ImportHistoryService,
  ) {}

  /**
   * IMP-3 step 5. Open question I: a file under 2,000 rows is written in one transaction, all or
   * nothing. A larger one is claimed here and written in the background, batch by batch, by a job
   * on the worker-heavy process: the claim and the outbox row that starts the job commit together
   * (section 2.2), so a claimed import always gets its job (ImportCommitJob).
   */
  async commit(actor: Actor, id: string) {
    const scope = scopeOf(actor);
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      // Locked and checked, so a double click or a retry cannot apply the file twice
      const claimed = await owned(actor, id, db, true);
      if (!actor.permissions.includes(permissionFor(claimed.kind)))
        throw forbidden();
      // Decided 23/12/2026: the Google Sheet's rows are written by its sync, once none is wrong
      if (
        claimed.status !== ImportStatus.Validated ||
        claimed.source !== 'FILE'
      )
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.ImportNotValidated,
        );
      // Decided 11/12/2026: a staff member's lead or client file goes to review instead
      if (needsReview(actor, claimed))
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.ImportReviewRequired,
        );
      await this.write(actor, claimed, now, db);
    });
    return this.history.detail(actor, id);
  }

  /**
   * Writes a checked import as its uploader, whose rights and agent decide the plan (an agent's
   * own leads go to them, IMP-26), whoever confirmed it: the uploader, or since 11/12/2026 the GA
   * director or Admin approving it. `claimed` is locked by the caller.
   */
  async write(
    uploader: Actor,
    claimed: Import,
    now: Date,
    db: EntityManager,
  ): Promise<void> {
    const scope = scopeOf(uploader);
    const rows = claimed.sheets.reduce((sum, sheet) => sum + sheet.found, 0);
    if (rows >= BATCH_THRESHOLD) {
      await updateImport(db, scope.tenantId, claimed.id, {
        status: ImportStatus.Committing,
        committedAt: now,
        progress: { done: 0, total: 0, failedBatches: 0, failedRows: 0 },
      });
      // Ids only (section 8.2): the job reads the import again and checks the uploader's rights
      await enqueue(db, {
        tenantId: scope.tenantId,
        topic: IMPORT_COMMIT_REQUESTED,
        payload: { importId: claimed.id, actorId: uploader.id },
      });
      return;
    }
    await updateImport(db, scope.tenantId, claimed.id, {
      status: ImportStatus.Committed,
      committedAt: now,
    });
    const planned = await this.planning.plan(uploader, claimed, db);
    const write: WriteState = { cycles: 0, failed: new Set() };
    for (const step of this.writeSteps.steps(
      uploader,
      claimed,
      planned,
      now,
      write,
      false,
    ))
      await step.run(db);
    await this.finishing.finish(uploader, claimed, planned, write, db);
  }
}
