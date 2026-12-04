import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { LeadOptionsService } from '../../leads/leads.api.js';
import { parseAgentRow } from '../parsing/agent-cells.rules.js';
import type { Cell } from '../parsing/cells.rules.js';
import { importMessage } from '../parsing/import-messages.constants.js';
import { parseLeadRow } from '../parsing/lead-cells.rules.js';
import { parseSuccessRow } from '../parsing/success-cells.rules.js';
import { owned, scopeOf } from '../shared/import.access.js';
import { MAX_ROWS_PER_IMPORT } from '../shared/import.constants.js';
import { ImportStatus } from '../shared/import.entities.js';
import type { ImportRow } from '../shared/import.entities.js';
import { insertImportErrors, updateImport } from '../shared/import.queries.js';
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
import type { AddImportRowsDto } from './import-session.dto.js';
import { insertStagedRows } from './import-session.queries.js';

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

/** IMP-3 step 2: the rows of a file, sent in parts of at most 500. */
@Injectable()
export class ImportRowsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadOptions: LeadOptionsService,
  ) {}

  private async leadImportLabels(scope: Scope) {
    const lists = await this.leadOptions.importLabels(scope);
    return {
      interest: { labels: lists.interest, hidden: lists.hidden.interest },
      care_status: {
        labels: lists.care_status,
        hidden: lists.hidden.care_status,
      },
    };
  }

  /** IMP-3 step 2: every cell is checked; good rows go to staging, never to business tables. */
  async addRows(actor: Actor, id: string, dto: AddImportRowsDto) {
    const scope = scopeOf(actor);
    // IMP-25 + OPT-10: the GA's own labels for interest and care status
    return this.tenantDb.run(scope, async (db) => {
      const current = await owned(actor, id, db, true);
      if (current.status !== ImportStatus.Parsing)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ImportNotOpen);
      const sheet = current.sheets.find((item) => item.name === dto.sheet);
      if (sheet?.status !== 'READY')
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.SheetNotReady);
      const total = current.sheets.reduce((sum, item) => sum + item.found, 0);
      if (total + dto.rows.length > MAX_ROWS_PER_IMPORT)
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.ImportTooLarge,
        );

      const catalogue =
        current.kind === 'LEADS'
          ? await this.leadImportLabels(scope)
          : undefined;
      const staged: Partial<ImportRow>[] = [];
      const problems: NewError[] = [];
      let rejectedRows = 0;
      for (const { r, c } of dto.rows) {
        const success = SUCCESS_KEYS.get(sheet.name);
        const { data, key, issues } =
          current.kind === 'LEADS'
            ? parseLeadRow(LEADS_SHEET, sheet.fields, c as Cell[], catalogue)
            : success
              ? parseSuccessRow(
                  success.template,
                  sheet.fields,
                  c as Cell[],
                  success.key,
                )
              : parseAgentRow(AGENTS_SHEET, sheet.fields, c as Cell[]);
        for (const issue of issues)
          problems.push({
            tenantId: scope.tenantId,
            importId: current.id,
            sheet: sheet.name,
            row: r,
            column: issue.column ?? null,
            code: issue.code,
            recordKey: key ?? null,
            messageVi: importMessage(issue.code, { v: issue.value }),
            severity: 'severity' in issue ? issue.severity : 'error',
          });
        if (!data) {
          rejectedRows++;
          continue;
        }
        staged.push({
          tenantId: scope.tenantId,
          importId: current.id,
          sheet: sheet.name,
          rowNo: r,
          key,
          data: data as unknown as Record<string, unknown>,
        });
      }

      await insertStagedRows(db, staged);
      await insertImportErrors(db, problems);
      const sheets = current.sheets.map((item) =>
        item.name === sheet.name
          ? {
              ...item,
              found: item.found + dto.rows.length,
              rejected: item.rejected + rejectedRows,
            }
          : item,
      );
      await updateImport(db, scope.tenantId, current.id, { sheets });
      return { staged: staged.length, rejected: rejectedRows };
    });
  }
}
