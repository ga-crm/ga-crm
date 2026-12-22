import { normalizeName, parsePhone } from '../../../common/normalize.js';
import {
  type ImportLabels,
  parseCareStatus,
  parseInterest,
} from '../../leads/leads.api.js';
import type { ParsedLeadRow } from '../../leads/leads.api.js';
import type {
  SheetTemplate,
  TemplateColumn,
} from '../templates/sheet-template.types.js';
import {
  asText,
  MAX_TEXT,
  parseWholeNumber,
  parseYesNo,
  readDateCell,
} from './cells.rules.js';
import type { Cell, RowIssue } from './cells.rules.js';

/** 13_Leads TUỔI: a person's age in years, 0 to 120. */
export const MAX_AGE = 120;

/** What the GA lists, for the columns that only take its values. */
export interface LeadLabels {
  interest: ImportLabels;
  care_status: ImportLabels;
  /** The value each label stands for, by the column's field; labels without case or marks. */
  lists: Partial<Record<string, ReadonlyMap<string, string>>>;
}

/** Section 19.7. Blank cells stay absent, because a blank never overwrites the CRM (IMP-27). */
export function parseLeadRow(
  template: SheetTemplate,
  fields: readonly string[],
  cells: readonly Cell[],
  catalogue?: LeadLabels,
): { data: ParsedLeadRow | null; key: string; issues: RowIssue[] } {
  const issues: RowIssue[] = [];
  const fail = (column: TemplateColumn, code: string, value?: string) =>
    issues.push({ column: column.header, code, value, severity: 'error' });
  // IMP-25, changed 22/12/2026 (owner): a value the GA does not list no longer refuses the row and
  // is never added to the list; the cell counts as blank, which makes a new lead "Chưa xác định"
  const unlisted = (column: TemplateColumn, code: string, value: string) =>
    issues.push({ column: column.header, code, value, severity: 'warning' });
  const values: Record<string, unknown> = {};
  let key = '';

  for (const column of template.columns) {
    const index = fields.indexOf(column.field);
    if (index < 0) continue;
    const cell = cells[index];
    const text = asText(cell);
    if (!text) {
      if (column.requiredColumn) fail(column, 'required');
      continue;
    }
    if (text.length > (column.maxLength ?? MAX_TEXT)) {
      fail(column, 'too_long');
      continue;
    }

    switch (column.type) {
      case 'phone': {
        key = text;
        // IMP-6: Excel turns a phone into a number and drops its leading zero
        const restored = /^[1-9]\d{8}$/.test(text);
        const phone = parsePhone(restored ? `0${text}` : text);
        if (!phone) {
          fail(column, 'invalid_phone', text);
          break;
        }
        values.phone = phone;
        key = phone;
        if (restored) {
          issues.push({
            column: column.header,
            code: 'padded_key',
            value: phone,
            severity: 'warning',
          });
        }
        break;
      }
      case 'date': {
        const parsed = readDateCell(column.field, text);
        if ('code' in parsed) fail(column, parsed.code, text);
        else values[column.field] = parsed.date;
        break;
      }
      case 'int': {
        const parsed = parseWholeNumber(cell);
        if (parsed === null) fail(column, 'invalid_number', text);
        // TUỔI: a person's age, which also keeps a huge number away from the int column
        else if (column.field === 'age' && parsed > MAX_AGE)
          fail(column, 'invalid_age', text);
        else values[column.field] = parsed;
        break;
      }
      case 'yesNo': {
        const parsed = parseYesNo(text);
        if (parsed === null) fail(column, 'invalid_yes_no', text);
        else values[column.field] = parsed;
        break;
      }
      case 'interest': {
        const parsed = parseInterest(text, catalogue?.interest);
        if (parsed) values[column.field] = parsed;
        else unlisted(column, 'unlisted_value', text);
        break;
      }
      case 'care': {
        const parsed = parseCareStatus(text, catalogue?.care_status);
        if (parsed) values[column.field] = parsed;
        else unlisted(column, 'unlisted_care', text);
        break;
      }
      default: {
        const read = listedText(column.field, text, catalogue);
        if ('code' in read) unlisted(column, read.code, text);
        else values[column.field] = read.value;
      }
    }
  }

  return issues.some((issue) => issue.severity === 'error')
    ? { data: null, key, issues }
    : { data: values as unknown as ParsedLeadRow, key, issues };
}

/** A text cell: the GA's own value for a column that only takes listed ones, else as written. */
function listedText(
  field: string,
  text: string,
  catalogue?: LeadLabels,
): { value: string } | { code: string } {
  const list = catalogue?.lists[field];
  const value = list ? list.get(normalizeName(text)) : text;
  if (value !== undefined) return { value };
  return {
    code: field === 'campaignName' ? 'unlisted_campaign' : 'unlisted_value',
  };
}
