import { sha256 } from '../../../common/crypto.js';
import { parsePhone } from '../../../common/normalize.js';
import { asText } from '../parsing/cells.rules.js';
import type { Cell } from '../parsing/cells.rules.js';
import type { SheetKind } from '../google-sheet/google-sheet.types.js';

export interface SheetRow {
  /** The row number the person sees in Google Sheets. */
  r: number;
  /** By field. */
  cells: Record<string, Cell>;
}

/**
 * The rows of the sheet from its columns. A row with none of `needs` is not a record yet (a
 * prefilled date, a dropdown's default, a total under the table) and is left out.
 */
export function rowsFrom(
  fields: readonly string[],
  columns: readonly (readonly Cell[])[],
  firstRow: number,
  needs: readonly string[],
): SheetRow[] {
  const height = Math.max(0, ...columns.map((column) => column.length));
  const rows: SheetRow[] = [];
  for (let at = 0; at < height; at++) {
    const cells = Object.fromEntries(
      fields.map((field, index) => [field, columns[index][at] ?? null]),
    );
    if (needs.some((field) => asText(cells[field])))
      rows.push({ r: firstRow + at, cells });
  }
  return rows;
}

/** Characters of a row's hash each field takes, so one field can be left out or added later. */
const PART = 8;
const BLANK = '-'.repeat(PART);

/** What a row says of these fields, whatever row or column it sits in. */
export const rowHash = (row: SheetRow, fields: readonly string[]): string =>
  fields
    .map((field) => {
      const cell = row.cells[field] ?? null;
      return cell === null ? BLANK : sha256(JSON.stringify(cell)).slice(0, PART);
    })
    .join('');

/**
 * Decided 24/12/2026 (owner): a hash made of the fields linked before, for those linked now. A
 * sheet linked again is only read where a row changed: a field no longer linked is forgotten, and
 * a new one counts as blank, so a row with nothing in it stays as taken in.
 */
export const hashFor = (
  hash: string,
  before: readonly string[],
  now: readonly string[],
): string =>
  now
    .map((field) => {
      const at = before.indexOf(field);
      return at < 0 ? BLANK : hash.slice(at * PART, (at + 1) * PART);
    })
    .join('');

/** A row of the sheet the CRM kept its own data for. */
export interface KeptRow {
  row: number;
  hash: string;
}

/**
 * IMP-26: the edited rows the CRM did not follow, because their date is not newer: those of this
 * run and those of earlier runs that still say the same, wherever they are now.
 */
export function keptRows(
  before: readonly KeptRow[],
  rows: readonly SheetRow[],
  checked: ReadonlySet<SheetRow>,
  kept: ReadonlySet<number>,
  fields: readonly string[],
): KeptRow[] {
  const known = new Set(before.map((item) => item.hash));
  return rows.flatMap((row) => {
    const hash = rowHash(row, fields);
    const still = checked.has(row) ? kept.has(row.r) : known.has(hash);
    return still ? [{ row: row.r, hash }] : [];
  });
}

/** What tells two rows of a sheet that they are about one record: the phone, or the policy. */
const RECORD_KEY: Readonly<
  Record<SheetKind, (row: SheetRow) => string | null>
> = {
  LEADS: (row) => parsePhone(asText(row.cells.phone)),
  CLIENTS: (row) => asText(row.cells.policyNo) || null,
};

/**
 * The rows a run checks: those not taken in yet, and any row about the same record as one of them,
 * so one written twice is found (IMP-9) even when one of the two is old.
 */
export function rowsToCheck(
  rows: readonly SheetRow[],
  taken: ReadonlySet<string>,
  kind: SheetKind,
  fields: readonly string[],
): SheetRow[] {
  const keyOf = RECORD_KEY[kind];
  const fresh = new Set(rows.filter((row) => !taken.has(rowHash(row, fields))));
  const keys = new Set([...fresh].map(keyOf).filter(Boolean));
  return rows.filter((row) => fresh.has(row) || keys.has(keyOf(row)));
}

/**
 * Decided 23/12/2026 (owner): any error or warning stops the whole sheet until it is fixed. Not
 * the ones nobody can fix because the sync is for them: a newer row updates its lead
 * (`lead_exists`), a changed share changes who serves the policy (`servicing_changed`).
 */
export const NOT_A_PROBLEM = ['lead_exists', 'servicing_changed'];

/** A 0-based column as its letters in Google Sheets: 0 is A, 26 is AA. */
export const columnLetters = (index: number): string =>
  (index >= 26 ? columnLetters(Math.floor(index / 26) - 1) : '') +
  String.fromCharCode(65 + (index % 26));

/** Opens the sheet with the cell selected. */
export const cellLink = (
  spreadsheetId: string,
  tabId: number,
  cell: string,
): string =>
  `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit#gid=${tabId}&range=${cell}`;
