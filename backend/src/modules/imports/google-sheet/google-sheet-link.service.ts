import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { asText } from '../parsing/cells.rules.js';
import { problemView } from '../sessions/import-session.view.js';
import { findImport } from '../shared/import.queries.js';
import { SHEET_COLUMNS } from '../google-sheet-reading/google-sheet-columns.data.js';
import {
  choosable,
  columnsByName,
  HEADER_SEARCH_ROWS,
  parseSheetLink,
} from '../google-sheet-reading/google-sheet-layout.rules.js';
import { agentNamed } from '../google-sheet-reading/google-sheet-parts.rules.js';
import { assertSyncs } from './google-sheet.access.js';
import { GoogleSheetHandoverService } from './google-sheet-handover.service.js';
import { GoogleSheetReaderService } from '../google-sheet-reading/google-sheet-reader.service.js';
import {
  clearKeptRows,
  deleteLink,
  dropUnwritten,
  findLink,
  linkedElsewhere,
  lockSpreadsheet,
  saveLink,
  setLinkEnabled,
  sheetProblems,
} from './google-sheet.queries.js';
import type {
  ReadGoogleSheetDto,
  SaveGoogleSheetDto,
} from './google-sheet.dto.js';
import type { SheetKind } from './google-sheet.types.js';
import {
  HANDOVERS,
  linkView,
  maskDigits,
  problemOnSheet,
} from './google-sheet.view.js';

/** The most problems the warning lists; the import's page has them all. */
const PROBLEMS_SHOWN = 100;

/** Decided 23/12/2026 (owner): linking a GA's Google Sheets, and what is wrong with them. */
@Injectable()
export class GoogleSheetLinkService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly reader: GoogleSheetReaderService,
    private readonly agents: AgentsService,
    private readonly audit: AuditService,
    private readonly platformDb: PlatformDb,
    private readonly handovers: GoogleSheetHandoverService,
  ) {}

  async view(actor: Actor, kind: SheetKind) {
    const scope = assertSyncs(actor, kind);
    const link = await this.tenantDb.run(scope, (db) =>
      findLink(db, scope.tenantId, kind),
    );
    return {
      email: await this.reader.email(),
      link: link ? linkView(link) : null,
    };
  }

  /** IMP-23, IMP-24: the columns a sheet of this kind may have, and the agents of the GA. */
  async setup(actor: Actor, kind: SheetKind) {
    const scope = assertSyncs(actor, kind);
    return {
      columns: SHEET_COLUMNS[kind].map((column) => ({
        field: column.field,
        header: column.header,
        required: column.requiredColumn,
        aliases: column.aliases ?? [],
      })),
      agents: await this.agents.listForPicker(scope),
    };
  }

  /** IMP-23, IMP-24: what the mapping screen needs, matched as far as the names allow. */
  async read(actor: Actor, kind: SheetKind, dto: ReadGoogleSheetDto) {
    const scope = assertSyncs(actor, kind);
    const { spreadsheetId, tabId } = this.target(dto.link);
    await this.assertFree(scope, spreadsheetId);
    const layout = await this.reader.layout(
      kind,
      spreadsheetId,
      dto.tabId ?? tabId,
      dto.headerRow,
    );
    const options = choosable(layout.headers, kind, SHEET_COLUMNS[kind]);
    const matched = columnsByName(layout.headers, SHEET_COLUMNS[kind]);
    const agentColumn =
      dto.agentColumn ??
      matched.find((column) => column.field === 'agentValue')?.index;
    return {
      title: layout.title,
      tabs: layout.tabs
        .filter((tab) => !tab.hidden || tab.id === layout.tab.id)
        .map(({ id, name }) => ({ id, name })),
      tabId: layout.tab.id,
      headerRow: layout.headerRow,
      rows: layout.head.slice(0, HEADER_SEARCH_ROWS).map((cells, index) => ({
        row: index + 1,
        text: maskDigits(
          cells.map(asCellText).filter(Boolean).slice(0, 3).join(', '),
        ).slice(0, 120),
      })),
      headers: options,
      columns: matched.map(({ field, index }) => ({ field, index })),
      agents:
        agentColumn === undefined ||
        !options.some((option) => option.index === agentColumn)
          ? []
          : await this.agentValues(
              scope,
              kind,
              spreadsheetId,
              layout,
              agentColumn,
            ),
    };
  }

  /** The different names in the agent column, each with the agent it clearly is. */
  private async agentValues(
    scope: { tenantId: string },
    kind: SheetKind,
    spreadsheetId: string,
    layout: { tab: { id: number }; headerRow: number; headers: string[] },
    index: number,
  ) {
    const { rows } = await this.reader.data(
      {
        kind,
        spreadsheetId,
        tabId: layout.tab.id,
        headerRow: layout.headerRow,
        columns: [
          { field: 'agentValue', header: layout.headers[index], index },
        ],
      },
      ['agentValue'],
    );
    const known = await this.agents.listForPicker(scope);
    return [...new Set(rows.map((row) => asText(row.cells.agentValue)))]
      .slice(0, 1000)
      .map((value) => ({
        value,
        agentCode: agentNamed(value, known),
      }));
  }

  /** Linked by whoever saves: the rows are checked and written with their rights. */
  async save(actor: Actor, kind: SheetKind, dto: SaveGoogleSheetDto) {
    const scope = assertSyncs(actor, kind);
    const { spreadsheetId } = this.target(dto.link);
    await this.assertFree(scope, spreadsheetId);
    const layout = await this.reader.layout(
      kind,
      spreadsheetId,
      dto.tabId,
      dto.headerRow,
    );
    const options = new Map(
      choosable(layout.headers, kind, SHEET_COLUMNS[kind]).map(
        ({ index, header }) => [index, header],
      ),
    );
    const fields = dto.columns.map((column) => column.field);
    const indexes = dto.columns.map((column) => column.index);
    const missing = SHEET_COLUMNS[kind].filter(
      (column) => column.requiredColumn && !fields.includes(column.field),
    );
    if (
      missing.length > 0 ||
      fields.some(
        (field) => !SHEET_COLUMNS[kind].some((item) => item.field === field),
      ) ||
      new Set(fields).size !== fields.length ||
      new Set(indexes).size !== indexes.length ||
      indexes.some((index) => !options.has(index))
    )
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.GoogleSheetColumns,
      );
    await this.tenantDb.run(scope, async (db) => {
      // Again, now that no other GA can be linking it at the same time
      await lockSpreadsheet(db, spreadsheetId);
      await this.assertFree(scope, spreadsheetId);
      if ((await findLink(db, scope.tenantId, kind))?.running)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.GoogleSheetBusy);
      await dropUnwritten(db, scope.tenantId, kind);
      await saveLink(db, scope.tenantId, {
        kind,
        spreadsheetId,
        title: layout.title,
        tabId: layout.tab.id,
        tabName: layout.tab.name,
        headerRow: layout.headerRow,
        columns: dto.columns.map(({ field, index }) => ({
          field,
          index,
          header: options.get(index)!,
        })),
        agents: dto.agents.map(({ value, agentCode }) => ({
          value: asText(value),
          agentCode: agentCode ?? null,
        })),
        ownerId: actor.id,
      });
      await this.record(actor, db, {
        kind,
        title: layout.title,
        tab: layout.tab.name,
        fields,
      });
    });
    return this.view(actor, kind);
  }

  async setEnabled(actor: Actor, kind: SheetKind, enabled: boolean) {
    const scope = assertSyncs(actor, kind);
    await this.tenantDb.run(scope, async (db) => {
      const link = await findLink(db, scope.tenantId, kind);
      if (!link) throw notFound();
      if (link.enabled === enabled) return;
      await setLinkEnabled(db, scope.tenantId, kind, enabled);
      await this.record(actor, db, {
        kind,
        title: link.title,
        enabled,
      });
    });
    return this.view(actor, kind);
  }

  /** Unlinks the sheet. What it brought in stays. */
  async remove(actor: Actor, kind: SheetKind): Promise<void> {
    const scope = assertSyncs(actor, kind);
    await this.tenantDb.run(scope, async (db) => {
      const link = await findLink(db, scope.tenantId, kind);
      if (!link) throw notFound();
      if (link.running)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.GoogleSheetBusy);
      await dropUnwritten(db, scope.tenantId, kind);
      await deleteLink(db, scope.tenantId, kind);
      await this.record(actor, db, {
        kind,
        title: link.title,
        unlinked: true,
      });
    });
  }

  /** The wrong cells that keep the sheet from being taken in, each with its address. */
  async problems(actor: Actor, kind: SheetKind) {
    const scope = assertSyncs(actor, kind);
    const nobody = { items: [], canConfirm: false };
    return this.tenantDb.run(scope, async (db) => {
      const link = await findLink(db, scope.tenantId, kind);
      const found =
        link?.status === 'BLOCKED' && link.openImportId
          ? await findImport(db, scope.tenantId, link.openImportId)
          : null;
      if (!link || !found) return { items: [], total: 0, handovers: nobody };
      const { items, total } = await sheetProblems(
        db,
        scope.tenantId,
        found.id,
        PROBLEMS_SHOWN,
        HANDOVERS,
      );
      const view = problemView(actor, found);
      return {
        total,
        handovers: await this.handovers.waiting(actor, scope, link, found),
        items: items.map((item) =>
          problemOnSheet(
            link,
            found.sheets.find((sheet) => sheet.name === item.sheet),
            item,
            view(item).messageVi,
          ),
        ),
      };
    });
  }

  /** IMP-26: the person has seen the rows the CRM did not follow. */
  async clearKept(actor: Actor, kind: SheetKind) {
    const scope = assertSyncs(actor, kind);
    await this.tenantDb.run(scope, (db) =>
      clearKeptRows(db, scope.tenantId, kind),
    );
    return this.view(actor, kind);
  }

  /**
   * Decided 24/12/2026 (owner): a spreadsheet belongs to the GA that linked it first. All GAs share
   * theirs with one service account, so a link alone would let another GA read it (TEN-1).
   */
  private async assertFree(scope: Scope, spreadsheetId: string) {
    const taken = await this.platformDb.run('google-sheet-owner', (db) =>
      linkedElsewhere(db, scope.tenantId, spreadsheetId),
    );
    if (taken)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.GoogleSheetTaken);
  }

  private target(link: string) {
    const target = parseSheetLink(link);
    if (!target)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.GoogleSheetLink);
    return target;
  }

  private record(
    actor: Actor,
    db: EntityManager,
    meta: Record<string, unknown>,
  ): Promise<void> {
    return this.audit.record(
      {
        tenantId: actor.tenantId,
        userId: actor.id,
        action: AuditAction.SettingsChange,
        entity: 'google_sheet',
        meta,
      },
      db,
    );
  }
}

const asCellText = (cell: string | number | boolean | null): string =>
  typeof cell === 'boolean' ? '' : asText(cell);
