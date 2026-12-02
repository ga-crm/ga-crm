import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AccessService } from '../../access/access.api.js';
import { issuedApe } from '../../clients/clients.api.js';
import { campaignFacets } from '../../leads/leads.api.js';
import { CampaignMembersService } from '../members/campaign-members.service.js';
import {
  campaignScope,
  managesCampaigns,
  requireCampaign,
  seesAllLeads,
} from '../shared/campaign.access.js';
import { userNames } from '../../users/users.api.js';
import { campaignCosts, countBy } from './campaign-stats.rules.js';
import { budgetOf, campaignView } from './campaign.view.js';

/** CMP-3: the campaign page. */
@Injectable()
export class CampaignDetailService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: AccessService,
    private readonly members: CampaignMembersService,
  ) {}

  /** CMP-3: the campaign page, counted over the leads this person sees (LEAD-6). */
  async detail(actor: Actor, id: string) {
    const scope = campaignScope(actor);
    return this.tenantDb.run(scope, async (db) => {
      const campaign = await requireCampaign(db, scope, id);
      const visible = await this.access.leadAgentCodes(actor, db);
      const facets = await campaignFacets(
        db,
        scope.tenantId,
        campaign.id,
        visible,
      );
      const byStage = countBy(facets.stage);
      const leads = Object.values(byStage).reduce(
        (sum, count) => sum + count,
        0,
      );
      const issued = byStage.ISSUED ?? 0;
      const applicationNos = facets.linked.flatMap((no) => no ?? []);
      const ape = applicationNos.length
        ? await issuedApe(db, scope.tenantId, applicationNos)
        : { ape: null };
      const seesAll = seesAllLeads(actor);
      const ownerIds = campaign.ownerUserId ? [campaign.ownerUserId] : [];
      const owners = new Map(
        (ownerIds.length > 0
          ? await userNames(db, scope.tenantId, ownerIds)
          : []
        ).map((user) => [user.id, user.name]),
      );
      return {
        campaign: campaignView(
          campaign,
          owners,
          managesCampaigns(actor) || seesAll,
        ),
        stats: {
          leads,
          byStage,
          byInterest: countBy(facets.interest),
          byCareStatus: countBy(facets.care_status),
          linkedClients: facets.linked.length,
          issued,
          issuedApeVnd: Number(ape.ape ?? 0),
          // CMP-3: only someone who sees every lead sees costs, which divide by every lead
          ...(seesAll
            ? campaignCosts(budgetOf(campaign), leads, issued)
            : { perLeadVnd: null, perIssuedVnd: null }),
        },
        members:
          campaign.type === 'SEMINAR'
            ? await this.members.rows(actor, db, scope, campaign.id, visible)
            : [],
        canManage: managesCampaigns(actor),
        // CMP-4: the form's settings, for whoever may change them
        publicForm: managesCampaigns(actor) ? campaign.publicForm : null,
      };
    });
  }
}
