import { HttpStatus } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Campaign } from './campaign.entities.js';

/**
 * The campaigns a lead names and its campaign memberships, as the leads module needs them. leads
 * sits below this module, so it declares what it needs (CampaignStore in leads.api.ts) and
 * CampaignHooksService registers these functions at start-up (docs/kien-truc-backend.md, 6.2).
 */

/** A campaign given with a lead must be one of the GA's (400 campaign_not_found). */
export async function requireCampaign(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<void> {
  const [found] = await rowsOf<{ id: string }>(
    db,
    `SELECT id FROM campaigns WHERE tenant_id = $1 AND id = $2`,
    [scope.tenantId, id],
  );
  if (!found)
    throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.CampaignNotFound);
}

export async function campaignNames(
  db: EntityManager,
  scope: Scope,
  ids: string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const found = await rowsOf<{ id: string; name: string }>(
    db,
    `SELECT id, name FROM campaigns WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
    [scope.tenantId, [...new Set(ids)]],
  );
  return new Map(found.map((item) => [item.id, item.name]));
}

/** IMP-28: the ids of the campaigns a file names, creating the ones the GA does not have. */
export async function campaignIdsByName(
  db: EntityManager,
  tenantId: string,
  names: string[],
): Promise<Map<string, string>> {
  const campaigns = db.getRepository(Campaign);
  const known = await campaigns
    .createQueryBuilder('campaign')
    .where('campaign.tenantId = :tenantId AND campaign.name = ANY(:names)', {
      tenantId,
      names,
    })
    .getMany();
  const campaignIds = new Map(known.map((item) => [item.name, item.id]));
  for (const name of names.filter((item) => !campaignIds.has(item))) {
    const created = await campaigns.save(campaigns.create({ tenantId, name }));
    campaignIds.set(name, created.id);
  }
  return campaignIds;
}

/** CMP-2: registering on a seminar's form makes the person a registered member. */
export async function registerMember(
  db: EntityManager,
  tenantId: string,
  campaignId: string,
  leadId: string,
  now: Date,
): Promise<void> {
  await db.query(
    `INSERT INTO campaign_members (tenant_id, campaign_id, lead_id, status, updated_at)
           VALUES ($1, $2, $3, 'REGISTERED', $4)
           ON CONFLICT (tenant_id, campaign_id, lead_id)
           DO UPDATE SET status = 'REGISTERED', updated_at = EXCLUDED.updated_at`,
    [tenantId, campaignId, leadId, now],
  );
}

/**
 * LEAD-41: `move` is [tenant, merged lead, kept lead]. A campaign the kept lead is already in
 * keeps one membership; the other memberships move to the kept lead.
 */
export async function moveMemberships(
  db: EntityManager,
  move: string[],
): Promise<void> {
  await db.query(
    `DELETE FROM campaign_members gone
          WHERE gone.tenant_id = $1 AND gone.lead_id = $2
            AND EXISTS (SELECT 1 FROM campaign_members kept
                         WHERE kept.tenant_id = $1 AND kept.lead_id = $3
                           AND kept.campaign_id = gone.campaign_id)`,
    move,
  );
  await db.query(
    `UPDATE campaign_members SET lead_id = $3 WHERE tenant_id = $1 AND lead_id = $2`,
    move,
  );
}
