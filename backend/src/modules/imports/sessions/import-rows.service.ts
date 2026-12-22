import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import {
  CampaignStoreService,
  LeadOptionsService,
} from '../../leads/leads.api.js';
import type { Cell } from '../parsing/cells.rules.js';
import type { LeadLabels } from '../parsing/lead-cells.rules.js';
import { readRow } from '../parsing/import-row.rules.js';
import { owned, scopeOf } from '../shared/import.access.js';
import { MAX_ROWS_PER_IMPORT } from '../shared/import.constants.js';
import { ImportStatus } from '../shared/import.entities.js';
import type { ImportRow } from '../shared/import.entities.js';
import { insertImportErrors, updateImport } from '../shared/import.queries.js';
import type { NewError } from '../shared/import.types.js';
import type { AddImportRowsDto } from './import-session.dto.js';
import { insertStagedRows } from './import-session.queries.js';

/** IMP-3 step 2: the rows of a file, sent in parts of at most 500. */
@Injectable()
export class ImportRowsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadOptions: LeadOptionsService,
    private readonly campaigns: CampaignStoreService,
  ) {}

  /** IMP-25 + OPT-10: the GA's own values for the columns of a lead file that only take them. */
  async leadImportLabels(scope: Scope): Promise<LeadLabels> {
    const lists = await this.leadOptions.importLabels(scope);
    const campaigns = await this.tenantDb.run(scope, (db) =>
      this.campaigns.get().campaignsByName(db, scope),
    );
    return {
      interest: { labels: lists.interest, hidden: lists.hidden.interest },
      care_status: {
        labels: lists.care_status,
        hidden: lists.hidden.care_status,
      },
      lists: {
        source: lists.source,
        phoneSource: lists.phone_source,
        campaignName: new Map(
          [...campaigns].map(([norm, campaign]) => [norm, campaign.name]),
        ),
      },
    };
  }

  /** IMP-3 step 2: every cell is checked; good rows go to staging, never to business tables. */
  async addRows(actor: Actor, id: string, dto: AddImportRowsDto) {
    const scope = scopeOf(actor);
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
        const read = readRow(current, sheet, r, c as Cell[], catalogue);
        staged.push(read.row);
        problems.push(...read.problems);
        if (read.rejected) rejectedRows++;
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
