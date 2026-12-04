import { Injectable } from '@nestjs/common';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { LeadOptionsService } from '../../leads/leads.api.js';
import { ReportAccess } from '../shared/report-scope.access.js';
import type { FunnelGroup } from './funnel.constants.js';
import type { FunnelQueryDto } from './funnel.dto.js';
import {
  campaignsWithIds,
  funnelGroups,
  issuedApplications,
} from './funnel.queries.js';
import { funnelRows, funnelTotal } from './funnel.rules.js';

/** R3 (section 13.2): the funnel by source, campaign or phone source. */
@Injectable()
export class FunnelService {
  constructor(
    private readonly reports: ReportAccess,
    private readonly leadOptions: LeadOptionsService,
  ) {}

  /**
   * R3 (section 13.2): leads dated in the period by source, campaign or phone source, down the
   * funnel: contacted, opportunity, won, linked to a client, issued. Cost per lead and per issued
   * case for campaigns with a budget, for whoever sees every lead (as on the campaign page).
   */
  async funnel(actor: Actor, query: FunnelQueryDto) {
    const { from, to } = this.reports.period(query);
    const groupBy: FunnelGroup = query.groupBy ?? 'source';
    return this.reports.run(actor, async (db, scope) => {
      const options = await this.leadOptions.list(scope, db);
      const opportunity = options
        .filter((option) => option.kind === 'interest' && option.isOpportunity)
        .map((option) => option.code);
      const groups = await funnelGroups(
        db,
        scope,
        groupBy,
        from,
        to,
        opportunity,
      );
      // R3: APE issued from the applications of linked leads (as CMP-3)
      const applicationNos = [
        ...new Set(groups.flatMap((group) => group.applicationNos)),
      ];
      const issued = applicationNos.length
        ? await issuedApplications(db, scope.tenantId, applicationNos)
        : [];
      const apeOf = new Map(
        issued.map((item) => [item.applicationNo, Number(item.apeVnd ?? 0)]),
      );
      const campaignIds =
        groupBy === 'campaign'
          ? groups.flatMap((group) => group.key ?? [])
          : [];
      const campaigns = campaignIds.length
        ? await campaignsWithIds(db, scope.tenantId, campaignIds)
        : [];
      const campaignOf = new Map(
        campaigns.map((campaign) => [campaign.id, campaign]),
      );
      const rows = funnelRows(groups, {
        groupBy,
        options,
        campaignOf,
        apeOf,
        seesAll: actor.permissions.includes(Permission.LeadsManage),
      });
      return { from, to, groupBy, rows, total: funnelTotal(rows) };
    });
  }
}
