import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode, forbidden } from '../../../common/errors.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { fileDate } from '../../../common/xlsx.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import type { ListLeadsQueryDto } from '../list/lead-list.dto.js';
import {
  countLeads,
  filterLeads,
  firstLeads,
  orderLeads,
} from '../list/lead-list.queries.js';
import { LeadOptionsService } from '../options/lead-options.service.js';
import { CampaignStoreService } from '../shared/campaign-store.service.js';
import { LeadAccess } from '../shared/lead.access.js';
import { LeadDeadlineService } from '../shared/lead-deadline.service.js';
import { leadWorkbook } from './lead-export.util.js';
import { leadFileRow } from './lead-export.view.js';
import { LEAD_EXPORT_MAX, LEAD_FILE_NAME } from './lead-file.constants.js';

/**
 * Decided 03/12/2026 (owner): "Tải về" on the lead list. The leads of the current filter, in list
 * order, as the customer's lead file (11 columns), which can be uploaded again as it is. Needs
 * `exports.data`; the export is audited in the same transaction (PDP-8); every phone is masked
 * except those of the downloader's own leads, and none for the GA director (PDP-3, 09/12/2026).
 */
@Injectable()
export class LeadExportService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly deadlines: LeadDeadlineService,
    private readonly agents: AgentsService,
    private readonly campaignStore: CampaignStoreService,
    private readonly leadOptions: LeadOptionsService,
    private readonly audit: AuditService,
  ) {}

  async export(
    actor: Actor,
    query: ListLeadsQueryDto,
    now = new Date(),
  ): Promise<{ fileName: string; content: Buffer }> {
    if (!actor.permissions.includes(Permission.ExportsData)) throw forbidden();
    // Decided 17/12/2026 (owner): "Lead chưa phân công" is for who gives leads out
    if (query.pool && !this.leadAccess.manages(actor)) throw forbidden();
    const scope = this.leadAccess.scopeOf(actor);
    const rows = await this.tenantDb.run(scope, async (db) => {
      const deadline = (await this.deadlines.deadline(scope, db)).ms;
      // PDP-3: since 15/12/2026 a line manager's file shows the numbers of their line's leads
      const line = await this.leadAccess.lineOf(actor, db);
      const filtered = async () =>
        filterLeads(
          await this.leadAccess.visibleLeads(actor, db),
          actor,
          query,
          now,
          deadline,
          { line },
        );
      const total = await countLeads(await filtered());
      if (total > LEAD_EXPORT_MAX)
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.ExportTooLarge);
      const leads = await firstLeads(
        orderLeads(await filtered(), query, now, deadline),
        LEAD_EXPORT_MAX,
      );
      const agentNames = await this.agents.namesByCode(
        scope,
        leads.flatMap((lead) => lead.assignedAgentCode ?? []),
        db,
      );
      const campaignNames = await this.campaignStore
        .get()
        .campaignNames(
          db,
          scope,
          leads.flatMap((lead) => lead.campaignId ?? []),
        );
      const options = await this.leadOptions.list(scope, db);
      const labels = (kind: string) =>
        new Map(
          options
            .filter((option) => option.kind === kind)
            .map((option) => [option.code, option.label]),
        );
      const lookups = {
        phoneOf: (lead: (typeof leads)[number]) =>
          this.leadAccess.phoneFor(actor, lead, line),
        agentNames,
        campaignNames,
        interestLabels: labels('interest'),
        careLabels: labels('care_status'),
      };
      // PDP-8: who exported what; never the rows themselves
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Export,
          entity: 'lead',
          meta: { file: 'leads', count: leads.length, filter: filterOf(query) },
        },
        db,
      );
      return leads.map((lead) => leadFileRow(lead, lookups));
    });
    const day = fileDate(now).split('/').reverse().join('');
    return {
      fileName: `${LEAD_FILE_NAME}_${day}.xlsx`,
      content: await leadWorkbook(rows),
    };
  }
}

/** The filter of an export, for the audit log: the names of the filters set, never a phone. */
function filterOf(query: ListLeadsQueryDto): string[] {
  return Object.entries(query)
    .filter(
      ([key, value]) =>
        value !== undefined &&
        value !== '' &&
        !['page', 'pageSize', 'q'].includes(key),
    )
    .map(([key]) => key)
    .concat(query.q ? ['q'] : []);
}
