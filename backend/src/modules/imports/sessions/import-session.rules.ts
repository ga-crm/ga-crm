import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { matchColumns } from '../parsing/cells.rules.js';
import { importMessage } from '../parsing/import-messages.constants.js';
import type { ImportKind, ImportSheet } from '../shared/import.entities.js';
import type { NewError } from '../shared/import.types.js';
import { LEADS_SHEET } from '../templates/lead-sheet.data.js';
import { classifySheet } from '../templates/sheet-classifier.rules.js';
import type { SheetTemplate } from '../templates/sheet-template.types.js';

const emptyCounts = {
  found: 0,
  inserted: 0,
  updated: 0,
  rejected: 0,
  skipped: 0,
  warnings: 0,
  managersCreated: 0,
};

/** What `create` is told about the file: its kind, its sheets and, for a lead file, the mapping. */
export interface FileOutline {
  kind: ImportKind;
  sheets: readonly { name: string; headers: string[] }[];
  mapping?: { columns: Record<string, number> };
}

/** A problem with a whole sheet or its header row. */
export function sheetError(
  importId: string,
  tenantId: string,
  sheet: string,
  code: string,
  col?: string,
): NewError {
  return {
    importId,
    tenantId,
    sheet,
    row: 1,
    column: col ?? null,
    code,
    messageVi: importMessage(code, { col }),
    severity: 'error',
  };
}

/** IMP-3 step 1: what can be imported from this file, and why the rest cannot. */
export function planSheets(
  actor: Actor,
  dto: FileOutline,
  wanted: readonly string[],
  importId: string,
  tenantId: string,
): { sheets: ImportSheet[]; sheetErrors: NewError[] } {
  const sheetErrors: NewError[] = [];

  const planSheet = (
    headers: string[],
    template: SheetTemplate,
    keptName: string,
    chosen?: Record<string, number>,
  ): ImportSheet => {
    const match = matchColumns(template, headers, dto.kind, chosen);
    const sheet: ImportSheet = {
      ...emptyCounts,
      ...match,
      name: keptName,
      status: 'READY',
    };
    for (const col of match.banned)
      sheetErrors.push(
        sheetError(importId, tenantId, keptName, 'banned_column', col),
      );
    // AGT-4: someone outside the tree who may not edit it has no rows they could write
    if (
      dto.kind === 'SUCCESS' &&
      !actor.permissions.includes(Permission.ImportsAgentTree) &&
      !actor.agentCode
    ) {
      sheetErrors.push(
        sheetError(importId, tenantId, keptName, 'sheet_not_allowed'),
      );
      return { ...sheet, status: 'BLOCKED', reason: 'sheet_not_allowed' };
    }
    // IMP-4: only this sheet is blocked; the others in the file carry on
    if (match.missingRequired.length > 0) {
      for (const col of match.missingRequired)
        sheetErrors.push(
          sheetError(
            importId,
            tenantId,
            keptName,
            'missing_required_column',
            col,
          ),
        );
      return {
        ...sheet,
        status: 'BLOCKED',
        reason: 'missing_required_column',
      };
    }
    return sheet;
  };

  const sheets: ImportSheet[] = dto.sheets.map(({ name, headers }) => {
    // IMP-23: a GA names its own sheet, and the person chose this one
    if (dto.kind === 'LEADS')
      return planSheet(headers, LEADS_SHEET, name, dto.mapping?.columns);
    const base = {
      ...emptyCounts,
      name,
      fields: [],
      present: [],
      missingRequired: [],
      banned: [],
    };
    const template = classifySheet(name);
    if (template === 'LATER') return { ...base, status: 'LATER' as const };
    if (template === 'IGNORED') return { ...base, status: 'IGNORED' as const };
    // Another screen imports this sheet: it is reported, and never planned or written
    if (!wanted.includes(template.name))
      return {
        ...base,
        name: template.name,
        status: 'IGNORED' as const,
        reason: 'other_scope',
      };
    return planSheet(headers, template, template.name);
  });
  return { sheets, sheetErrors };
}
