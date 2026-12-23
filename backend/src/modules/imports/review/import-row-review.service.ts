import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { seesEveryContact } from '../../access/access.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { maskPhone } from '../../leads/leads.api.js';
import type { Cell } from '../parsing/cells.rules.js';
import { readRow, templateOf } from '../parsing/import-row.rules.js';
import { crossRowErrors } from '../planning/cross-row.rules.js';
import { ImportPlanningService } from '../planning/import-planning.service.js';
import { deleteCrossRowErrors } from '../commit/import-commit.queries.js';
import { ImportHistoryService } from '../sessions/import-history.service.js';
import { ImportRowsService } from '../sessions/import-rows.service.js';
import { readable, scopeOf } from '../shared/import.access.js';
import type { Import, ImportSheet } from '../shared/import.entities.js';
import { insertImportErrors, updateImport } from '../shared/import.queries.js';
import { insertStagedRows } from '../sessions/import-session.queries.js';
import { problemView } from '../sessions/import-session.view.js';
import type { ImportRowsQueryDto } from './import-review.dto.js';
import {
  dropStagedRow,
  lockedStagedRow,
  rowProblems,
  stagedRowsPage,
} from './import-row-review.queries.js';
import { ImportReviewService } from './import-review.service.js';

/** CLAUDE.md rule 3: the cells of a file that hold a customer's contact data or care note. */
// Decided 13/12/2026: the customer phone of an activity file is contact data too (PDP-3)
const CONTACT_FIELDS = new Set([
  'phone',
  'customerPhone',
  'homePhone',
  'email',
  'address',
  'contactAddress',
  'careInfo',
]);

const shown = (value: unknown) =>
  value === null || value === undefined ? '' : String(value);

/**
 * Decided 11/12/2026 (owner): while a file waits for review, the GA director or Admin corrects its
 * cells or leaves rows out, rather than sending it back. Every change reads the row again and
 * checks the whole file again as its uploader, so the preview stays what approval writes (IMP-3).
 */
@Injectable()
export class ImportRowReviewService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly reviews: ImportReviewService,
    private readonly rows: ImportRowsService,
    private readonly planning: ImportPlanningService,
    private readonly history: ImportHistoryService,
    private readonly audit: AuditService,
  ) {}

  /**
   * The rows of one sheet with their problems, for whoever may read the import, while its rows are
   * staged (decided 23/12/2026: the uploader looks the file over before sending or writing it).
   * Contact cells, and the messages quoting them, are masked for who may not see them.
   */
  async list(actor: Actor, id: string, query: ImportRowsQueryDto) {
    const scope = scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const found = await readable(actor, id, db);
      const sheet = found.sheets.find((item) => item.name === query.sheet);
      if (!sheet) throw notFound();
      const template = templateOf(found, sheet.name);
      const sees = actor.id === found.userId || seesEveryContact(actor);
      const view = problemView(actor, found);
      const columns = sheet.fields.map((field) => ({
        field,
        header:
          template.columns.find((column) => column.field === field)?.header ??
          field,
        masked: !sees && CONTACT_FIELDS.has(field),
      }));
      const page = await stagedRowsPage(db, scope.tenantId, found.id, {
        sheet: sheet.name,
        problems: !!query.problems,
        page: query.page,
        pageSize: query.pageSize,
      });
      const problems = await rowProblems(
        db,
        scope.tenantId,
        found.id,
        sheet.name,
        page.items.map((row) => row.row_no),
      );
      return {
        columns,
        total: page.total,
        problemRows: page.problemRows,
        page: query.page,
        pageSize: query.pageSize,
        items: page.items.map((row) => ({
          id: row.id,
          rowNo: row.row_no,
          read: row.read,
          cells: row.cells
            ? columns.map((column, index) =>
                column.masked && shown(row.cells?.[index])
                  ? maskPhone('')
                  : shown(row.cells?.[index]),
              )
            : null,
          problems: problems
            .filter((problem) => problem.row === row.row_no)
            .map((problem) => ({
              column: problem.column,
              code: problem.code,
              message: view({
                sheet: sheet.name,
                code: problem.code,
                recordKey: null,
                messageVi: problem.message_vi,
              }).messageVi,
              severity: problem.severity,
            })),
        })),
      };
    });
  }

  /** The reviewer's corrected cells; a masked contact cell keeps what the file had. */
  async edit(actor: Actor, id: string, rowId: string, cells: string[]) {
    return this.change(actor, id, rowId, async (found, sheet, row, db) => {
      if (!row.cells || cells.length !== sheet.fields.length)
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
      const sees = actor.id === found.userId || seesEveryContact(actor);
      const next = sheet.fields.map((field, index) =>
        !sees && CONTACT_FIELDS.has(field)
          ? (row.cells?.[index] ?? null)
          : cells[index] === ''
            ? null
            : cells[index],
      );
      const changed = sheet.fields.filter(
        (_field, index) => shown(next[index]) !== shown(row.cells?.[index]),
      );
      const catalogue =
        found.kind === 'LEADS'
          ? await this.rows.leadImportLabels(scopeOf(actor))
          : undefined;
      const read = readRow(found, sheet, row.row_no, next as Cell[], catalogue);
      await dropStagedRow(db, found.tenantId, found.id, row);
      await insertStagedRows(db, [read.row]);
      await insertImportErrors(db, read.problems);
      // AUD-4: which columns changed, never what a customer's cells hold
      return { review: 'ROW_EDITED', columns: changed };
    });
  }

  /** The row is left out of the file: it will not be written. */
  async remove(actor: Actor, id: string, rowId: string) {
    return this.change(actor, id, rowId, async (found, sheet, row, db) => {
      await dropStagedRow(db, found.tenantId, found.id, row);
      sheet.found = Math.max(0, sheet.found - 1);
      return { review: 'ROW_REMOVED' };
    });
  }

  private async change(
    actor: Actor,
    id: string,
    rowId: string,
    apply: (
      found: Import,
      sheet: ImportSheet,
      row: {
        id: string;
        sheet: string;
        row_no: number;
        cells: unknown[] | null;
      },
      db: EntityManager,
    ) => Promise<Record<string, unknown>>,
  ) {
    const scope = scopeOf(actor);
    await this.tenantDb.run(scope, async (db) => {
      const found = await this.reviews.pending(scope, id, db);
      if (!isId(rowId)) throw notFound();
      const row = await lockedStagedRow(db, scope.tenantId, found.id, rowId);
      const sheet = found.sheets.find((item) => item.name === row?.sheet);
      if (!row || !sheet) throw notFound();
      const uploader = await this.reviews.uploaderOf(scope, found);
      const meta = await apply(found, sheet, row, db);
      await this.recheck(scope, uploader, found, db);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'import',
          entityId: found.id,
          meta: {
            ...meta,
            fileName: found.fileName,
            uploaderId: found.userId,
            sheet: sheet.name,
            row: row.row_no,
          },
        },
        db,
      );
    });
    return this.history.detail(actor, id);
  }

  /** IMP-3: the whole file is checked again as its uploader, with the counts and plan problems. */
  private async recheck(
    scope: Scope,
    uploader: Actor,
    found: Import,
    db: EntityManager,
  ): Promise<void> {
    const planned = await this.planning.plan(uploader, found, db);
    const sheets = await this.planning.counts(found, planned, db);
    await updateImport(db, scope.tenantId, found.id, { sheets });
    await deleteCrossRowErrors(db, scope.tenantId, found.id);
    await insertImportErrors(db, crossRowErrors(planned, found));
  }
}
