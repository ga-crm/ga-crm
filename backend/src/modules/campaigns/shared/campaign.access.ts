import type { EntityManager } from 'typeorm';
import { forbidden, notFound } from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import type { Campaign } from './campaign.entities.js';
import { campaignById } from './campaign.queries.js';

/** Campaigns belong to a GA: an account without one gets 403. */
export function campaignScope(actor: Actor): Scope {
  if (!actor.tenantId) throw forbidden();
  return { tenantId: actor.tenantId };
}

/** CMP-5 */
export function managesCampaigns(actor: Actor): boolean {
  return actor.permissions.includes(Permission.CampaignsManage);
}

export function requireCampaignManage(actor: Actor): void {
  if (!managesCampaigns(actor)) throw forbidden();
}

/** Whoever sees every lead of the GA sees costs, since only they see every lead counted. */
export function seesAllLeads(actor: Actor): boolean {
  return actor.permissions.includes(Permission.LeadsManage);
}

/** A campaign of the person's GA; another GA's campaign looks missing (TEN-3). */
export async function requireCampaign(
  db: EntityManager,
  scope: Scope,
  id: string,
  options: { lock?: boolean } = {},
): Promise<Campaign> {
  if (!isId(id)) throw notFound();
  const campaign = await campaignById(db, scope.tenantId, id, options.lock);
  // TEN-3: another GA's campaign looks missing
  if (!campaign) throw notFound();
  return campaign;
}
