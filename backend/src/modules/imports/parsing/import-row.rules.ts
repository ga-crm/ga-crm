import type {
  Import,
  ImportRow,
  ImportSheet,
} from '../shared/import.entities.js';
import type { NewError } from '../shared/import.types.js';
import { ACTIVITIES_SHEET } from '../templates/activity-sheet.data.js';
import { AGENTS_SHEET } from '../templates/agent-sheet.data.js';
import { LEADS_SHEET } from '../templates/lead-sheet.data.js';
import type { SheetTemplate } from '../templates/sheet-template.types.js';
import {
  APPLICATIONS_SHEET,
  CLIENTS_SHEET,
  POLICIES_SHEET,
  PRODUCTS_SHEET,
} from '../templates/success-sheets.data.js';
import { parseAgentRow } from './agent-cells.rules.js';
import type { Cell } from './cells.rules.js';
import { importMessage } from './import-messages.constants.js';
import { parseLeadRow } from './lead-cells.rules.js';
import { parseSuccessRow } from './success-cells.rules.js';

/** Sections 19.3-19.6: each Success sheet with the field that keys its rows. */
const SUCCESS_KEYS = new Map<string, { template: SheetTemplate; key: string }>([
  [CLIENTS_SHEET.name, { template: CLIENTS_SHEET, key: 'clientCode' }],
  [POLICIES_SHEET.name, { template: POLICIES_SHEET, key: 'policyNo' }],
  [PRODUCTS_SHEET.name, { template: PRODUCTS_SHEET, key: 'policyNo' }],
  [
    APPLICATIONS_SHEET.name,
    { template: APPLICATIONS_SHEET, key: 'applicationNo' },
  ],
  [ACTIVITIES_SHEET.name, { template: ACTIVITIES_SHEET, key: 'activityId' }],
]);

/** IMP-25 + OPT-10: the GA's own labels for interest and care status, for a lead file. */
export type LeadCatalogue = Parameters<typeof parseLeadRow>[3];

/** The template a sheet of this import is read with. */
export function templateOf(
  current: Pick<Import, 'kind'>,
  sheet: string,
): SheetTemplate {
  if (current.kind === 'LEADS') return LEADS_SHEET;
  return SUCCESS_KEYS.get(sheet)?.template ?? AGENTS_SHEET;
}

/**
 * IMP-3 step 2: one row of a sheet, read cell by cell. A row with an error is staged too, with no
 * data, so the GA director or Admin can correct it while the file waits (decided 11/12/2026).
 */
export function readRow(
  current: Pick<Import, 'id' | 'tenantId' | 'kind'>,
  sheet: Pick<ImportSheet, 'name' | 'fields'>,
  rowNo: number,
  cells: Cell[],
  catalogue?: LeadCatalogue,
): { row: Partial<ImportRow>; problems: NewError[]; rejected: boolean } {
  const success = SUCCESS_KEYS.get(sheet.name);
  const { data, key, issues } =
    current.kind === 'LEADS'
      ? parseLeadRow(LEADS_SHEET, sheet.fields, cells, catalogue)
      : success
        ? parseSuccessRow(success.template, sheet.fields, cells, success.key)
        : parseAgentRow(AGENTS_SHEET, sheet.fields, cells);
  const problems: NewError[] = issues.map((issue) => ({
    tenantId: current.tenantId,
    importId: current.id,
    sheet: sheet.name,
    row: rowNo,
    column: issue.column ?? null,
    code: issue.code,
    recordKey: key ?? null,
    messageVi: importMessage(issue.code, { v: issue.value }),
    severity: 'severity' in issue ? issue.severity : 'error',
  }));
  return {
    row: {
      tenantId: current.tenantId,
      importId: current.id,
      sheet: sheet.name,
      rowNo,
      key: data ? (key ?? null) : null,
      data: (data as unknown as Record<string, unknown>) ?? null,
      cells,
    },
    problems,
    rejected: !data,
  };
}
