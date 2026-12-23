import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { ImportHistoryService } from '../sessions/import-history.service.js';
import { owned, scopeOf } from '../shared/import.access.js';
import { ImportStatus } from '../shared/import.entities.js';
import { insertImportErrors, updateImport } from '../shared/import.queries.js';
import { crossRowErrors } from './cross-row.rules.js';
import { ImportPlanningService } from './import-planning.service.js';

/** IMP-3 step 4: the preview, before anything is written. */
@Injectable()
export class ImportValidationService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly planning: ImportPlanningService,
    private readonly history: ImportHistoryService,
  ) {}

  /** IMP-3 step 4: the preview. Nothing is written to business data yet. */
  async validate(actor: Actor, id: string) {
    const scope = scopeOf(actor);
    await this.tenantDb.run(scope, async (db) => {
      const current = await owned(actor, id, db, true);
      if (current.status !== ImportStatus.Parsing)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ImportNotOpen);
      const planned = await this.planning.plan(actor, current, db);
      const sheets = await this.planning.counts(current, planned, db);
      await updateImport(db, scope.tenantId, current.id, {
        status: ImportStatus.Validated,
        sheets,
        ...(current.handovers &&
          planned.success && {
            handovers: {
              ...current.handovers,
              wanted: planned.success.handovers,
            },
          }),
      });
      await insertImportErrors(db, crossRowErrors(planned, current));
    });
    return this.history.detail(actor, id);
  }
}
