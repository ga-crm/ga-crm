import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor } from '../../../common/rbac.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { ProductCodeRequestsService } from '../../products/products.api.js';
import { crossRowErrors } from '../planning/cross-row.rules.js';
import type { Planned } from '../planning/import-plan.types.js';
import { ImportPlanningService } from '../planning/import-planning.service.js';
import { scopeOf } from '../shared/import.access.js';
import { ImportStatus } from '../shared/import.entities.js';
import type { Import, ImportProgress } from '../shared/import.entities.js';
import {
  deleteStagedRows,
  insertImportErrors,
  updateImport,
} from '../shared/import.queries.js';
import { deleteCrossRowErrors } from './import-commit.queries.js';
import type { WriteState } from './import-commit.rules.js';

/** The end of every commit, in one go or in batches. */
@Injectable()
export class ImportFinishService {
  constructor(
    private readonly planning: ImportPlanningService,
    private readonly audit: AuditService,
    private readonly productCodes: ProductCodeRequestsService,
  ) {}

  /** The end of every commit: counts, errors, staging cleared, status, and the IMPORT audit (AUD-3). */
  async finish(
    actor: Actor,
    current: Import,
    planned: Planned,
    write: WriteState,
    db: EntityManager,
    progress?: ImportProgress,
  ): Promise<void> {
    const scope = scopeOf(actor);
    const sheets = await this.planning.counts(current, planned, db);
    await updateImport(db, scope.tenantId, current.id, {
      sheets,
      ...(progress && { status: ImportStatus.Committed, progress }),
    });
    await deleteCrossRowErrors(db, scope.tenantId, current.id);
    await insertImportErrors(db, crossRowErrors(planned, current));
    await deleteStagedRows(db, scope.tenantId, current.id);
    // Decided 09/12/2026 (confirmed 10/12/2026): codes the catalogue lacks wait for the GA director
    const pendingCodes = await this.productCodes.recordFromImport(
      scope,
      actor.id,
      { importId: current.id, fileName: current.fileName },
      (planned.success?.productCodes ?? []).map(({ policyNos, ...code }) => ({
        ...code,
        policies: policyNos.length,
      })),
      db,
    );

    const totals = {
      inserted: 0,
      updated: 0,
      rejected: 0,
      skipped: 0,
      warnings: 0,
    };
    for (const sheet of sheets)
      for (const key of Object.keys(totals) as (keyof typeof totals)[])
        totals[key] += sheet[key];
    await this.audit.record(
      {
        tenantId: scope.tenantId,
        userId: actor.id,
        action: AuditAction.Import,
        entity: 'import',
        entityId: current.id,
        meta: {
          fileName: current.fileName,
          kind: current.kind,
          scope: current.scope,
          ...totals,
          sheets: sheets
            .filter((sheet) => sheet.status === 'READY')
            .map((sheet) => sheet.name),
          cycles: write.cycles,
          ...(pendingCodes > 0 && { pendingCodes }),
          ...(progress && {
            batches: progress.total,
            failedBatches: progress.failedBatches,
            failedRows: progress.failedRows,
          }),
        },
      },
      db,
    );
  }
}
