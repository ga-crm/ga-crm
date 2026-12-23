import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { GoogleSheets } from '../adapters/google-sheets.port.js';
import type { GoogleCell, GoogleTab } from '../adapters/google-sheets.port.js';
import { RECORD_FIELDS, SHEET_COLUMNS } from './google-sheet-columns.data.js';
import {
  findHeaderRow,
  HEAD_ROWS,
  headersAt,
  isDay,
  locate,
  readsDayFirst,
  readsRaw,
  toCell,
} from './google-sheet-layout.rules.js';
import { rowsFrom } from './google-sheet-rows.rules.js';
import type { SheetRow } from './google-sheet-rows.rules.js';
import type {
  GoogleSheetLink,
  LinkedColumn,
  SheetKind,
} from '../google-sheet/google-sheet.types.js';

export interface SheetLayout {
  title: string;
  locale: string;
  tabs: GoogleTab[];
  tab: GoogleTab;
  head: GoogleCell[][];
  headerRow: number;
  headers: string[];
  /** The first row under the headers. */
  firstRow: number;
}

export interface SheetData {
  title: string;
  tab: GoogleTab;
  /** The width of the sheet's header, so a column keeps its place in the import. */
  width: number;
  columns: LinkedColumn[];
  rows: SheetRow[];
}

/** Reads a linked sheet from Google: its headers first, then only the linked columns. */
@Injectable()
export class GoogleSheetReaderService {
  constructor(private readonly sheets: GoogleSheets) {}

  email(): Promise<string | null> {
    return this.sheets.email();
  }

  /** The tab asked for (the first visible one by default) and its headers. */
  async layout(
    kind: SheetKind,
    spreadsheetId: string,
    tabId?: number,
    headerRow?: number,
  ): Promise<SheetLayout> {
    const { title, locale, tabs } = await this.sheets.open(spreadsheetId);
    const tab =
      tabId === undefined
        ? tabs.find((item) => !item.hidden)
        : tabs.find((item) => item.id === tabId);
    if (!tab)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.GoogleSheetTab);
    const head = await this.sheets.head(
      spreadsheetId,
      tab.name,
      Math.max(HEAD_ROWS, (headerRow ?? 0) + HEAD_ROWS),
    );
    const known = SHEET_COLUMNS[kind];
    const row = headerRow ?? findHeaderRow(head, tab.merges, known);
    const { headers, lastRow } = headersAt(head, row, tab.merges, known);
    return {
      title,
      locale,
      tabs,
      tab,
      head,
      headerRow: row,
      headers,
      firstRow: lastRow + 1,
    };
  }

  /**
   * Every row of a linked sheet that holds one of `needs`. A linked column that is gone stops the
   * read.
   */
  async data(
    link: Pick<
      GoogleSheetLink,
      'kind' | 'spreadsheetId' | 'tabId' | 'headerRow' | 'columns'
    >,
    needs: readonly string[] = RECORD_FIELDS[link.kind],
  ): Promise<SheetData> {
    const layout = await this.layout(
      link.kind,
      link.spreadsheetId,
      link.tabId,
      link.headerRow,
    );
    const { columns, missing } = locate(link.columns, layout.headers);
    if (missing.length > 0)
      throw new ApiException(
        HttpStatus.CONFLICT,
        ErrorCode.GoogleSheetColumns,
        { issues: [{ path: 'columns', message: missing.join(', ') }] },
      );
    const types = columns.map(
      ({ field }) =>
        SHEET_COLUMNS[link.kind].find((column) => column.field === field)
          ?.type ?? 'text',
    );
    if (types.some(isDay) && !readsDayFirst(layout.locale))
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.GoogleSheetLocale);
    const read = await this.sheets.columns(
      link.spreadsheetId,
      layout.tab.name,
      columns.map(({ index }, at) => ({
        index,
        fromRow: layout.firstRow,
        raw: readsRaw(types[at]),
      })),
    );
    return {
      title: layout.title,
      tab: layout.tab,
      width: layout.headers.length,
      columns,
      rows: rowsFrom(
        columns.map((column) => column.field),
        read.map((cells, at) => cells.map((cell) => toCell(types[at], cell))),
        layout.firstRow,
        needs,
      ),
    };
  }
}
