import type { PlanIssue } from '../../agents/agents.api.js';
import { importMessage } from '../parsing/import-messages.constants.js';
import type { Import } from '../shared/import.entities.js';
import type { NewError } from '../shared/import.types.js';
import type { Planned } from './import-plan.types.js';

/** IMP-9 and section 12: what the plans found across rows, stored as errors of their rows. */
export function crossRowErrors(planned: Planned, current: Import): NewError[] {
  return [...planned.results].flatMap(([sheet, result]) =>
    result.issues.map((issue: PlanIssue) => ({
      importId: current.id,
      tenantId: current.tenantId,
      sheet,
      row: issue.row,
      column: issue.column ?? null,
      code: issue.code,
      recordKey: issue.key ?? null,
      messageVi: importMessage(issue.code),
      severity: issue.severity,
      crossRow: true,
    })),
  );
}
