import type { Campaign } from '../shared/campaign.entities.js';

/** bigint comes back as a string; the API sends a number. */
export const budgetOf = (campaign: Campaign): number | null =>
  campaign.budgetVnd === null ? null : Number(campaign.budgetVnd);

/** A campaign as the API sends it; the budget only to whoever may see it (CMP-3). */
export function campaignView(
  campaign: Campaign,
  owners: Map<string, string>,
  showBudget: boolean,
) {
  return {
    id: campaign.id,
    name: campaign.name,
    type: campaign.type,
    status: campaign.status,
    channel: campaign.channel,
    startDate: campaign.startDate,
    endDate: campaign.endDate,
    budgetVnd: showBudget ? budgetOf(campaign) : null,
    ownerUserId: campaign.ownerUserId,
    ownerName: campaign.ownerUserId
      ? (owners.get(campaign.ownerUserId) ?? null)
      : null,
    notes: campaign.notes,
    eventAt: campaign.eventAt,
    location: campaign.location,
  };
}
