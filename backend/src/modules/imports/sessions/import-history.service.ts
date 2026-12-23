import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { forbidden } from '../../../common/errors.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { canRead, readable, scopeOf } from '../shared/import.access.js';
import { ImportStatus } from '../shared/import.entities.js';
import type { Import } from '../shared/import.entities.js';
import { needsReview, revertible } from '../shared/import-review.rules.js';
import { buildErrorReport } from '../shared/import-workbook.util.js';
import type {
  ListImportErrorsQueryDto,
  ListImportsQueryDto,
} from './import-session.dto.js';
import { userNames } from '../../users/users.api.js';
import {
  importErrorsOf,
  importErrorsPage,
  importsPage,
  pendingReviews,
  problemTotals,
  uploaderIds,
} from './import-session.queries.js';
import { problemView, toSummary } from './import-session.view.js';

/** IMP-12 and IMP-10: the history of imports, one import, its errors and their report. */
@Injectable()
export class ImportHistoryService {
  constructor(private readonly tenantDb: TenantDb) {}

  /** IMP-12 */
  async list(actor: Actor, query: ListImportsQueryDto) {
    const scope = scopeOf(actor);
    if (!canRead(actor)) throw forbidden();
    return this.tenantDb.run(scope, async (db) => {
      const all = actor.permissions.includes(Permission.ImportsViewAll);
      const [items, total] = await importsPage(
        db,
        scope.tenantId,
        {
          userId: all ? query.userId : actor.id,
          status: query.status,
          kind: query.kind,
        },
        query.page,
        query.pageSize,
      );
      const names = await namesOf(db, scope.tenantId, items.flatMap(people));
      const reviewer = actor.permissions.includes(Permission.ImportsReview);
      return {
        items: items.map((item) => toSummary(item, names)),
        page: query.page,
        pageSize: query.pageSize,
        total,
        // Decided 11/12/2026: what waits for the GA director or Admin
        ...(reviewer && {
          pendingReview: await pendingReviews(db, scope.tenantId),
        }),
      };
    });
  }

  /** Decided 11/12/2026: the uploaders the GA's history can be narrowed to, by name. */
  async uploaders(actor: Actor) {
    const scope = scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const names = await namesOf(
        db,
        scope.tenantId,
        await uploaderIds(db, scope.tenantId),
      );
      return {
        items: [...names]
          .map(([id, name]) => ({ id, name }))
          .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
      };
    });
  }

  async detail(actor: Actor, id: string) {
    const scope = scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const item = await readable(actor, id, db);
      const counts = await problemTotals(db, scope.tenantId, item.id);
      const names = await namesOf(db, scope.tenantId, people(item));
      const own = item.userId === actor.id;
      const reviewer = actor.permissions.includes(Permission.ImportsReview);
      return {
        ...toSummary(item, names),
        errorsTotal: counts.errors,
        warningsTotal: counts.warnings,
        skippedTotal: counts.skipped,
        // Decided 11/12/2026: a staff member's lead or client file is sent, not written
        canCommit:
          own && item.source === 'FILE' && !needsReview(actor, item),
        canSubmit:
          own && item.source === 'FILE' && needsReview(actor, item),
        canReview: reviewer && item.status === ImportStatus.PendingReview,
        canRevert: reviewer && revertible(item),
        // Decided 11/12/2026: the reviewer corrects cells or leaves rows out while the file waits
        canEditRows: reviewer && item.status === ImportStatus.PendingReview,
        // The rows of a checked file stay staged until it is written, refused or cancelled
        hasRows:
          item.status === ImportStatus.Validated ||
          item.status === ImportStatus.PendingReview,
      };
    });
  }

  async listErrors(actor: Actor, id: string, query: ListImportErrorsQueryDto) {
    const scope = scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const found = await readable(actor, id, db);
      const view = problemView(actor, found);
      const [items, total] = await importErrorsPage(
        db,
        {
          tenantId: scope.tenantId,
          importId: found.id,
          ...(query.sheet && { sheet: query.sheet }),
          ...(query.severity && { severity: query.severity }),
        },
        query.page,
        query.pageSize,
      );
      return {
        items: items.map((item) => ({
          id: item.id,
          sheet: item.sheet,
          row: item.row,
          column: item.column,
          code: item.code,
          ...view(item),
          severity: item.severity,
        })),
        page: query.page,
        pageSize: query.pageSize,
        total,
      };
    });
  }

  async report(actor: Actor, id: string): Promise<Buffer> {
    const scope = scopeOf(actor);
    const items = await this.tenantDb.run(scope, async (db) => {
      const found = await readable(actor, id, db);
      const view = problemView(actor, found);
      return (await importErrorsOf(db, scope.tenantId, found.id)).map(
        (item) => {
          const { recordKey, messageVi } = view(item);
          return {
            sheet: item.sheet,
            row: item.row,
            column: item.column ?? undefined,
            recordKey: recordKey ?? undefined,
            severity: item.severity,
            messageVi,
          };
        },
      );
    });
    return buildErrorReport(items);
  }
}

/** The people an import names: its uploader, reviewer and whoever deleted its data. */
const people = (item: Import): string[] =>
  [item.userId, item.reviewedBy, item.revertedBy].filter(
    (id): id is string => !!id,
  );

/** The names of the people who started these imports. */
async function namesOf(
  db: EntityManager,
  tenantId: string,
  ids: string[],
): Promise<Map<string, string>> {
  const users = await userNames(db, tenantId, [...new Set(ids)]);
  return new Map(users.map((user) => [user.id, user.name]));
}
