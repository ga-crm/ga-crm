import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { forbidden } from '../../../common/errors.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { canRead, readable, scopeOf } from '../shared/import.access.js';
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
  problemTotals,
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
      const [items, total] = await importsPage(
        db,
        scope.tenantId,
        actor.permissions.includes(Permission.ImportsViewAll)
          ? undefined
          : actor.id,
        query.page,
        query.pageSize,
      );
      const names = await namesOf(
        db,
        scope.tenantId,
        items.map((item) => item.userId),
      );
      return {
        items: items.map((item) => toSummary(item, names)),
        page: query.page,
        pageSize: query.pageSize,
        total,
      };
    });
  }

  async detail(actor: Actor, id: string) {
    const scope = scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const item = await readable(actor, id, db);
      const counts = await problemTotals(db, scope.tenantId, item.id);
      const names = await namesOf(db, scope.tenantId, [item.userId]);
      return {
        ...toSummary(item, names),
        errorsTotal: counts.errors,
        warningsTotal: counts.warnings,
        skippedTotal: counts.skipped,
        canCommit: item.userId === actor.id,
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

/** The names of the people who started these imports. */
async function namesOf(
  db: EntityManager,
  tenantId: string,
  ids: string[],
): Promise<Map<string, string>> {
  const users = await userNames(db, tenantId, [...new Set(ids)]);
  return new Map(users.map((user) => [user.id, user.name]));
}
