import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode, forbidden } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { enqueue } from '../../../core/persistence/outbox.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { ImportPlanningService } from '../planning/import-planning.service.js';
import { ImportHistoryService } from '../sessions/import-history.service.js';
import { owned, permissionFor, scopeOf } from '../shared/import.access.js';
import {
  BATCH_THRESHOLD,
  IMPORT_COMMIT_REQUESTED,
} from '../shared/import.constants.js';
import { ImportStatus } from '../shared/import.entities.js';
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
        // Ids only (section 8.2): the job reads the import again and checks the uploader's rights
        await enqueue(db, {
          tenantId: scope.tenantId,
          topic: IMPORT_COMMIT_REQUESTED,
          payload: { importId: claimed.id, actorId: actor.id },
        });
        return;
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
    });
    return this.history.detail(actor, id);
  }
}
