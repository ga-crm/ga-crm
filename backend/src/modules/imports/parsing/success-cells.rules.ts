import {
  APPLICATION_KEY,
  CLIENT_CODE,
  GENDERS,
  POLICY_NO,
  SUCCESS_ACTIVITY_TYPES,
} from '../../clients/clients.api.js';
import { PRODUCT_KEY } from '../../products/products.api.js';
import type { SuccessActivityType } from '../../clients/clients.api.js';
import { normalizeName, parsePhone } from '../../../common/normalize.js';
import type {
  CellType,
  SheetTemplate,
  TemplateColumn,
} from '../templates/sheet-template.types.js';
import type { Cell, RowIssue } from './cells.rules.js';
import {
  parseDate,
  parseWholeNumber,
  parseYesNo,
  readDateCell,
} from './cells.rules.js';

const MAX_TEXT = 500; // Section 19.1

const asText = (cell: Cell | undefined): string =>
  cell === null || cell === undefined
    ? ''
    : String(cell).normalize('NFC').trim();

const normalizeList = (value: string) =>
  value.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

/** IMP-6: the length each kind of key is padded back to, and the code a bad one reports. */
const KEYS: Partial<
  Record<CellType, { pattern: RegExp; length?: number; code: string }>
> = {
  clientKey: { pattern: CLIENT_CODE, length: 10, code: 'invalid_key_client' },
  policyKey: { pattern: POLICY_NO, length: 9, code: 'invalid_key_policy' },
  agentKey: { pattern: /^\d{1,20}$/, code: 'invalid_key_agent' },
  applicationKey: { pattern: APPLICATION_KEY, code: 'invalid_key_application' },
  productKey: { pattern: PRODUCT_KEY, code: 'invalid_key_product' },
};

/**
 * IMP-6: a key Excel turned into a number lost its leading zeros. Digits shorter than the template
 * length get them back, with a warning; anything else that does not match is refused.
 */
export function parseKey(
  type: CellType,
  value: string,
): { key: string; padded: boolean } | null {
  const rule = KEYS[type];
  if (!rule) return null;
  if (rule.pattern.test(value)) return { key: value, padded: false };
  if (rule.length && /^\d+$/.test(value) && value.length < rule.length) {
    return { key: value.padStart(rule.length, '0'), padded: true };
  }
  return null;
}

/**
 * IMP-8: `60%`, `60` and `0.6` all mean sixty percent. A number cell of at most 1 is a fraction,
 * because that is how Excel stores a cell formatted as a percentage.
 */
export function parsePercent(cell: Cell | undefined): number | null {
  if (typeof cell === 'number') {
    const value = cell <= 1 ? cell * 100 : cell;
    return value >= 0 && value <= 100 ? Math.round(value * 100) / 100 : null;
  }
  const text = asText(cell).replace(',', '.');
  const match = /^(\d+(?:\.\d+)?)\s*(%?)$/.exec(text);
  if (!match) return null;
  const number = Number(match[1]);
  const value =
    !match[2] && text.includes('.') && number <= 1 ? number * 100 : number;
  return value >= 0 && value <= 100 ? Math.round(value * 100) / 100 : null;
}

/**
 * IMP-8: `dd/mm/yyyy hh:mm` in Vietnam time, or an ISO timestamp with its zone. Returns an ISO
 * string, so staged rows stay plain JSON. Decided 03/12/2026: a date alone (`dd/mm/yyyy`, as the
 * client file writes "Thời gian đăng ký eKYC") is that day at 00:00; decided 07/12/2026: so is a
 * two-digit year (`23/9/26 08:11`), read as 20yy.
 */
export function parseDateTime(value: string): string | null {
  // Decided 07/12/2026: the client file writes "23/9/26 08:11", a two-digit year of this century
  const short = /^(\d{1,2}\/\d{1,2}\/)(\d{2})(\s.*)?$/.exec(value.trim());
  if (short) return parseDateTime(`${short[1]}20${short[2]}${short[3] ?? ''}`);
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value.trim()))
    return parseDateTime(`${value.trim()} 00:00`);
  const local =
    /^(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(
      value.trim(),
    );
  if (local) {
    const date = parseDate(local[1]);
    const [hours, minutes, seconds] = [local[2], local[3], local[4] ?? '0'].map(
      Number,
    );
    if (!date || hours > 23 || minutes > 59 || seconds > 59) return null;
    const pad = (part: number) => String(part).padStart(2, '0');
    return new Date(
      `${date}T${pad(hours)}:${pad(minutes)}:${pad(seconds)}+07:00`,
    ).toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2}T.+(Z|[+-]\d{2}:?\d{2})$/.test(value.trim())) {
    const date = new Date(value.trim());
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return null;
}

/** IMP-31: the English names Success writes next to (or instead of) the number. */
const ACTIVITY_NAMES: [SuccessActivityType, readonly string[]][] = [
  ['CHECKIN', ['CHECKIN', 'CHECK IN', 'CHECK-IN', 'CHECKINS']],
  ['CALL', ['CALL', 'CALLS']],
  [
    'SOCIAL_POST',
    ['SOCIAL_POST', 'SOCIAL POST', 'SOCIAL POSTS', 'POST', 'POSTS'],
  ],
  ['MEETING', ['MEETING', 'MEETINGS', 'MEET']],
  ['COACHING', ['COACHING', 'COACH']],
  ['OTHER', ['OTHER', 'OTHERS']],
  ['PROPOSAL', ['PROPOSAL', 'PROPOSALS']],
];

/**
 * IMP-31: `activity_type_id` as 1-7, as a number followed by its name ("2 Calls"), or as the name
 * alone ("Calls"). A number and a name that disagree are refused rather than guessed.
 */
export function parseActivityType(value: string): SuccessActivityType | null {
  const match = /^(\d+)?\s*[-.:)]?\s*(.*)$/.exec(value.trim());
  if (!match) return null;
  const byNumber = match[1]
    ? SUCCESS_ACTIVITY_TYPES[Number(match[1]) - 1]
    : undefined;
  if (match[1] && !byNumber) return null;
  const name = normalizeName(match[2] ?? '');
  const byName = name
    ? ACTIVITY_NAMES.find(([, names]) => names.includes(name))?.[0]
    : undefined;
  if (name && !byName) return null;
  if (byNumber && byName && byNumber !== byName) return null;
  return byNumber ?? byName ?? null;
}

/** IMP-8: `dd/mm`, a day that exists in some year (29/02 included). */
export function parseDayMonth(value: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})$/.exec(value.trim());
  if (!match) return null;
  const [day, month] = [Number(match[1]), Number(match[2])];
  const date = new Date(Date.UTC(2024, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

const GENDER_SPELLINGS: [(typeof GENDERS)[number], readonly string[]][] = [
  ['Nam', ['NAM', 'MALE', 'M']],
  ['Nữ', ['NU', 'FEMALE', 'F']],
];

/**
 * 02_Clients "Giới Tính" is free text in Success ("NAM", "nu", "Male"), while the client form takes
 * only `Nam` or `Nữ` (GENDERS). Known spellings, in any case and with or without marks, become the
 * form's value; anything else is kept as written.
 */
export function normalizeGender(value: string): string {
  const wanted = normalizeName(value);
  return (
    GENDER_SPELLINGS.find(([, spellings]) => spellings.includes(wanted))?.[0] ??
    value
  );
}

/**
 * Section 19.3-19.5: every cell of one row of 02-05. Blank cells stay absent, so a missing value
 * never erases what is stored (IMP-5). Returns the record, or the reasons it cannot be used.
 */
export function parseSuccessRow(
  template: SheetTemplate,
  fields: readonly string[],
  cells: readonly Cell[],
  keyField: string,
): { data: Record<string, unknown> | null; key: string; issues: RowIssue[] } {
  const issues: RowIssue[] = [];
  const fail = (column: TemplateColumn, code: string, value?: string) =>
    issues.push({ column: column.header, code, value, severity: 'error' });
  const values: Record<string, unknown> = {};

  for (const column of template.columns) {
    const index = fields.indexOf(column.field);
    if (index < 0) continue;
    const cell = cells[index];
    const text = asText(cell);
    if (!text) {
      if (column.requiredColumn && !column.allowBlank) fail(column, 'required');
      continue;
    }
    if (text.length > (column.maxLength ?? MAX_TEXT)) {
      fail(column, 'too_long');
      continue;
    }
    readSuccessCell(column, cell, text, values, issues);
  }

  const key = (values[keyField] as string | undefined) ?? '';
  return issues.some((issue) => issue.severity === 'error')
    ? {
        data: null,
        key: key || asText(cells[fields.indexOf(keyField)]),
        issues,
      }
    : { data: values, key, issues };
}

/**
 * Section 19.3-19.6: one filled cell of 02-07, by the type of its column. The value goes to
 * `values`; what is wrong with it goes to `issues`.
 */
function readSuccessCell(
  column: TemplateColumn,
  cell: Cell | undefined,
  text: string,
  values: Record<string, unknown>,
  issues: RowIssue[],
): void {
  const fail = (failed: TemplateColumn, code: string, value?: string) =>
    issues.push({ column: failed.header, code, value, severity: 'error' });
  switch (column.type) {
    case 'clientKey':
    case 'policyKey':
    case 'agentKey':
    case 'applicationKey':
    case 'productKey':
      readKeyCell(column, text, values, issues);
      break;
    case 'date': {
      const parsed = readDateCell(column.field, text);
      if ('code' in parsed) fail(column, parsed.code, text);
      else values[column.field] = parsed.date;
      break;
    }
    case 'datetime': {
      const parsed = parseDateTime(text);
      if (parsed) values[column.field] = parsed;
      else fail(column, 'invalid_datetime', text);
      break;
    }
    case 'dayMonth': {
      const parsed = parseDayMonth(text);
      if (parsed) values[column.field] = parsed;
      else fail(column, 'invalid_day_month', text);
      break;
    }
    case 'int': {
      const parsed = parseWholeNumber(cell);
      if (parsed === null) fail(column, 'invalid_number', text);
      else values[column.field] = parsed;
      break;
    }
    case 'sumAssured': {
      // Decided 07/12/2026: the insurer writes "Chi tiết theo điều khoản Hợp đồng" for a benefit
      // without one sum; any other text is still a mistake
      const parsed = parseWholeNumber(cell);
      if (parsed !== null) values[column.field] = parsed;
      else if (normalizeName(text).includes('THEO DIEU KHOAN'))
        values.sumAssuredNote = text;
      else fail(column, 'invalid_number', text);
      break;
    }
    case 'percent': {
      const parsed = parsePercent(cell);
      if (parsed === null) fail(column, 'invalid_percent', text);
      else values[column.field] = parsed;
      break;
    }
    case 'yesNo': {
      const parsed = parseYesNo(text);
      if (parsed === null) fail(column, 'invalid_yes_no', text);
      else values[column.field] = parsed;
      break;
    }
    case 'activityType': {
      const parsed = parseActivityType(text);
      if (parsed) values[column.field] = parsed;
      else fail(column, 'invalid_activity_type', text);
      break;
    }
    case 'phone': {
      // IMP-32: an optional column; a number that cannot be read is left out, not fatal. Decided
      // 07/12/2026: a mobile number Excel stored as a number lost its leading 0 (912345678)
      const parsed =
        parsePhone(text) ??
        (/^[35789]\d{8}$/.test(text) ? parsePhone(`0${text}`) : null);
      if (parsed) values[column.field] = parsed;
      else
        issues.push({
          column: column.header,
          code: 'invalid_phone',
          value: text,
          severity: 'warning',
        });
      break;
    }
    case 'list': {
      // IMP-7: case and spaces do not matter; the stored value is the list's own spelling
      const wanted = normalizeList(text);
      const parsed = column.list?.find(
        (item) => normalizeList(item) === wanted,
      );
      if (parsed) values[column.field] = parsed;
      else fail(column, 'invalid_list', text);
      break;
    }
    default:
      values[column.field] =
        column.field === 'gender' ? normalizeGender(text) : text;
  }
}

/** IMP-6: a key cell, padded back when Excel dropped its leading zeros. */
function readKeyCell(
  column: TemplateColumn,
  text: string,
  values: Record<string, unknown>,
  issues: RowIssue[],
): void {
  const parsed = parseKey(column.type, text);
  if (!parsed) {
    issues.push({
      column: column.header,
      code: KEYS[column.type]!.code,
      value: text,
      severity: 'error',
    });
    return;
  }
  values[column.field] = parsed.key;
  if (parsed.padded) {
    issues.push({
      column: column.header,
      code: 'padded_key',
      value: parsed.key,
      severity: 'warning',
    });
  }
}
