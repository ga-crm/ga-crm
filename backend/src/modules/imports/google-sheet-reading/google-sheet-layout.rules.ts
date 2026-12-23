import {
  asText,
  isBannedHeader,
  normalizeHeader,
} from '../parsing/cells.rules.js';
import type { Cell } from '../parsing/cells.rules.js';
import type {
  CellType,
  TemplateColumn,
} from '../templates/sheet-template.types.js';
import type { ImportKind } from '../shared/import.entities.js';
import type {
  LinkedColumn,
  SheetKind,
} from '../google-sheet/google-sheet.types.js';

/** IMP-23: the header is looked for in the first ten rows, its second line in the two below. */
export const HEADER_SEARCH_ROWS = 10;
export const SUB_HEADER_ROWS = 2;
export const HEAD_ROWS = HEADER_SEARCH_ROWS + SUB_HEADER_ROWS;

/** What a sheet's import is recorded as. */
export const IMPORT_KINDS: Readonly<Record<SheetKind, ImportKind>> = {
  LEADS: 'LEADS',
  CLIENTS: 'SUCCESS',
};

type RawCell = string | number | boolean | null | undefined;
type Row = readonly RawCell[];
type Column = Pick<TemplateColumn, 'field' | 'header' | 'aliases'>;
interface Merge {
  r: number;
  s: number;
  e: number;
}

const LINK =
  /^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{20,100})(?:[/?#]|$)/;

/** The spreadsheet a pasted link names, and the tab it was copied from. */
export function parseSheetLink(
  link: string,
): { spreadsheetId: string; tabId?: number } | null {
  const id = LINK.exec(link.trim())?.[1];
  if (!id) return null;
  const tab = /[#?&]gid=(\d{1,12})/.exec(link)?.[1];
  return { spreadsheetId: id, ...(tab && { tabId: Number(tab) }) };
}

const cellOf = (cell: RawCell): string =>
  typeof cell === 'boolean' ? '' : asText(cell);

function knownHeaders(columns: readonly Column[]): Map<string, string> {
  const known = new Map<string, string>();
  for (const column of columns)
    for (const name of [column.header, ...(column.aliases ?? [])])
      known.set(normalizeHeader(name), column.field);
  return known;
}

/**
 * IMP-23: the headers at a 1-based row, as the browser reads a GA's own file (decided 25/11/2026,
 * `headerBlock` in frontend/src/lib/leadImport.ts): under a merged group, or a blank header, the
 * column's name may sit in one of the two rows below. `lastRow` is the last row the names take.
 */
export function headersAt(
  head: readonly Row[],
  headerRow: number,
  merges: readonly Merge[],
  columns: readonly Column[],
): { headers: string[]; lastRow: number } {
  const row = head[headerRow - 1] ?? [];
  const known = knownHeaders(columns);
  const below = head.slice(headerRow, headerRow + SUB_HEADER_ROWS);
  const width = Math.max(row.length, ...below.map((line) => line.length));
  const headers = Array.from({ length: width }, (_, index) =>
    cellOf(row[index]),
  );
  if (!headers.some((header) => known.has(normalizeHeader(header))))
    return { headers, lastRow: headerRow };
  let lastRow = headerRow;
  headers.forEach((header, index) => {
    const group = merges.some(
      (item) => item.r === headerRow && item.s <= index && index <= item.e,
    );
    if (header && !group) return;
    const at = below.findIndex((line) =>
      known.has(normalizeHeader(cellOf(line[index]))),
    );
    headers[index] = at < 0 ? '' : cellOf(below[at][index]);
    if (at >= 0) lastRow = Math.max(lastRow, headerRow + at + 1);
  });
  return { headers, lastRow };
}

/** IMP-23: the 1-based row whose headers name the most columns. */
export function findHeaderRow(
  head: readonly Row[],
  merges: readonly Merge[],
  columns: readonly Column[],
): number {
  let best = { row: 1, score: 0 };
  for (let row = 1; row <= Math.min(HEADER_SEARCH_ROWS, head.length); row++) {
    const { headers } = headersAt(head, row, merges, columns);
    const score = columnsByName(headers, columns).length;
    if (score > best.score) best = { row, score };
  }
  return best.row;
}

/** IMP-23: by name and alias; the first column wins when a sheet repeats a header. */
export function columnsByName(
  headers: readonly string[],
  columns: readonly Column[],
): LinkedColumn[] {
  const known = knownHeaders(columns);
  const found = new Map<string, LinkedColumn>();
  headers.forEach((header, index) => {
    const field = known.get(normalizeHeader(header));
    if (field && !found.has(field)) found.set(field, { field, header, index });
  });
  return [...found.values()];
}

/** The headers a person may pick from: never one that holds forbidden data (PDP-1). */
export function choosable(
  headers: readonly string[],
  kind: SheetKind,
  columns: readonly Column[],
) {
  const known = knownHeaders(columns);
  return headers.flatMap((header, index) =>
    header &&
    (known.has(normalizeHeader(header)) ||
      !isBannedHeader(header, IMPORT_KINDS[kind]))
      ? [{ index, header }]
      : [],
  );
}

/**
 * Where the linked columns are now. One that moved is found by its header; one renamed or removed
 * is named, and nothing is read from a column that may hold something else.
 */
export function locate(
  linked: readonly LinkedColumn[],
  headers: readonly string[],
): { columns: LinkedColumn[]; missing: string[] } {
  const names = headers.map(normalizeHeader);
  const columns: LinkedColumn[] = [];
  const missing: string[] = [];
  for (const column of linked) {
    const name = normalizeHeader(column.header);
    const index =
      names[column.index] === name ? column.index : names.indexOf(name);
    if (index < 0) missing.push(column.header);
    else columns.push({ ...column, index });
  }
  return { columns, missing };
}

export const isDay = (type: CellType): boolean =>
  type === 'date' || type === 'datetime';

/**
 * Decided 24/12/2026 (owner): in a sheet set to the United States, 05/06/2026 is stored as May 6
 * while 13/05/2026 stays text, so nothing shows which days are wrong. Only Vietnamese sheets are
 * read, which is one setting to change.
 */
export const readsDayFirst = (locale: string): boolean =>
  /^vi(?:[_-]|$)/i.test(locale);

/** Types whose stored value is read: a date's day and a phone's digits do not follow its format. */
export const readsRaw = (type: CellType): boolean =>
  ['date', 'datetime', 'phone', 'int', 'percent', 'yesNo'].includes(type) ||
  type in KEY_DIGITS;

/** DATA-1: the digits of a code Google may hold as a number, without its leading zeros. */
const KEY_DIGITS: Partial<Record<CellType, number>> = {
  clientKey: 10,
  policyKey: 9,
};

const FORMULA_ERROR = /^#(N\/A|REF!|VALUE!|NAME\?|DIV\/0!|NUM!|NULL!|ERROR!)$/;

/** Google counts days from 30/12/1899. */
function dayText(serial: number): string {
  const day = new Date(
    Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000,
  );
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${pad(day.getUTCDate())}/${pad(day.getUTCMonth() + 1)}/${day.getUTCFullYear()}`;
}

/** The time of day in the fraction, in whole minutes. */
function minuteText(serial: number): string {
  const minutes = Math.round(serial * 1440);
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${dayText(minutes / 1440)} ${pad(Math.floor((minutes % 1440) / 60))}:${pad(minutes % 60)}`;
}

/** A Google cell as a file's cell would come: dates as dd/mm/yyyy, a broken formula as blank. */
export function toCell(type: CellType, value: RawCell): Cell {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') {
    if (type === 'yesNo') return value ? 'Có' : 'Chưa';
    return value ? 'TRUE' : 'FALSE';
  }
  if (typeof value === 'number') {
    if (type === 'date') return dayText(value);
    if (type === 'datetime') return minuteText(value);
    // Google drops the leading zero of a phone typed as a number; nobody mistyped it
    const digits = String(value);
    // The file import pads them the same way (07/12/2026); a code typed as text is taken as written
    const length = KEY_DIGITS[type];
    if (length && /^\d+$/.test(digits)) return digits.padStart(length, '0');
    if (type === 'phone' && /^[1-9]\d{8}$/.test(digits)) return `0${digits}`;
    return value;
  }
  const text = value.trim();
  return !text || FORMULA_ERROR.test(text) ? null : text;
}
