import { normalizeName } from '../../../common/normalize.js';
import type { ImportKind } from '../shared/import.entities.js';
import type {
  SheetTemplate,
  TemplateColumn,
} from '../templates/sheet-template.types.js';

export type Cell = string | number | null;

export const MAX_TEXT = 500; // Section 19.1

export const normalizeHeader = (value: string): string =>
  value.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

const BANNED_ALWAYS = [
  'CCCD',
  'CMND',
  'CAN CUOC',
  'CHUNG MINH',
  'HO CHIEU',
  'PASSPORT',
  'TAI KHOAN',
  'NGAN HANG',
  'BANK',
];
const BANNED_IN_SUCCESS = ['BENH', 'SUC KHOE', 'HEALTH'];

/** Section 19.10. Called only for headers outside the template. */
export function isBannedHeader(
  header: string,
  kind: ImportKind = 'SUCCESS',
): boolean {
  const normalized = normalizeName(header);
  // PDP-2: a GA's own lead file may hold health notes
  const words =
    kind === 'LEADS' ? BANNED_ALWAYS : [...BANNED_ALWAYS, ...BANNED_IN_SUCCESS];
  return words.some((word) => normalized.includes(word));
}

export interface SheetColumnMatch {
  fields: string[];
  present: number[];
  missingRequired: string[];
  banned: string[];
}

/** Section 19.1: which file column feeds which template field, and what the file must not contain. */
export function matchColumns(
  template: SheetTemplate,
  headers: readonly string[],
  kind: ImportKind = 'SUCCESS',
  chosen?: Readonly<Record<string, number>>,
): SheetColumnMatch {
  const fieldByHeader = new Map<string, TemplateColumn>();
  for (const column of template.columns) {
    for (const name of [column.header, ...(column.aliases ?? [])]) {
      fieldByHeader.set(normalizeHeader(name), column);
    }
  }
  const isTemplateHeader = (header: string) =>
    fieldByHeader.has(normalizeHeader(header));

  const fields: string[] = [];
  const present: number[] = [];
  const banned: string[] = [];
  // IMP-23: a person's choice of column overrides the match by name
  const chosenField = new Map(
    Object.entries(chosen ?? {}).map(([field, index]) => [index, field]),
  );
  const known = new Set(template.columns.map((column) => column.field));
  headers.forEach((header, index) => {
    const picked = chosenField.get(index);
    const column =
      chosen !== undefined
        ? template.columns.find(
            (item) => item.field === picked && known.has(picked),
          )
        : fieldByHeader.get(normalizeHeader(header));
    if (
      header.trim() &&
      isBannedHeader(header, kind) &&
      !isTemplateHeader(header)
    ) {
      // Never read, even if someone maps it by mistake
      banned.push(header.trim());
    } else if (column) {
      // The first column wins when a file repeats a header
      if (!fields.includes(column.field)) {
        fields.push(column.field);
        present.push(index);
      }
    }
  });

  const missingRequired = template.columns
    .filter((column) => column.requiredColumn && !fields.includes(column.field))
    .map((column) => column.header);
  return { fields, present, missingRequired, banned };
}

/** IMP-8 + DATA-2: `dd/mm/yyyy` in, `YYYY-MM-DD` out. A day that is not on the calendar is refused. */
export function parseDate(value: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const [day, month, year] = [match[1], match[2], match[3]].map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(day)}`;
}

const EARLIEST_BIRTH_DATE = '1900-01-01';

/** Today in Vietnam, `YYYY-MM-DD`. */
const todayInVietnam = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );

/** The fields of 01_Agents and 02_Clients that hold a birth date. */
export const BIRTH_DATE_FIELDS: ReadonlySet<string> = new Set(['dob']);

/**
 * DATA-2, as the manual forms check it (IsBirthDate in common/validators.ts): a birth date is not
 * before 1900 and not later than today. `date` is `YYYY-MM-DD`.
 */
export function isPlausibleBirthDate(date: string): boolean {
  return date >= EARLIEST_BIRTH_DATE && date <= todayInVietnam();
}

/**
 * Reads a date cell. Returns the date, or the row-issue code: `invalid_date` for a day not on the
 * calendar, `invalid_birth_date` for a birth date in the future or before 1900.
 */
export function readDateCell(
  field: string,
  text: string,
): { date: string } | { code: 'invalid_date' | 'invalid_birth_date' } {
  const date = parseDate(text);
  if (!date) return { code: 'invalid_date' };
  if (BIRTH_DATE_FIELDS.has(field) && !isPlausibleBirthDate(date))
    return { code: 'invalid_birth_date' };
  return { date };
}

/** IMP-7 */
export function matchList(
  value: string,
  list: readonly string[],
): string | undefined {
  const wanted = normalizeHeader(value);
  return list.find((item) => normalizeHeader(item) === wanted);
}

export interface CellIssue {
  column: string;
  code: string;
  value?: string;
}

export const asText = (cell: Cell | undefined): string =>
  cell === null || cell === undefined
    ? ''
    : String(cell).normalize('NFC').trim();

/** IMP-8: `13000000`, `13.000.000` and `13,000,000`. */
export function parseWholeNumber(cell: Cell | undefined): number | null {
  if (typeof cell === 'number') {
    return Number.isInteger(cell) && cell >= 0 ? cell : null;
  }
  const text = asText(cell);
  if (!/^\d{1,3}([.,]\d{3})*$|^\d+$/.test(text)) return null;
  return Number(text.replace(/[.,]/g, ''));
}

/** IMP-7 */
export function parseYesNo(value: string): boolean | null {
  const normalized = normalizeName(value);
  if (['CO', 'YES', 'Y', '1'].includes(normalized)) return true;
  if (['CHUA', 'NO', 'N', '0', 'KHONG'].includes(normalized)) return false;
  return null;
}

export interface RowIssue extends CellIssue {
  severity: 'error' | 'warning';
}
