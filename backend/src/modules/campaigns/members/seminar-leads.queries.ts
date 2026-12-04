import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { Visible } from '../../leads/leads.api.js';
import type { MemberStatus } from '../shared/campaign.entities.js';

/**
 * The one statement of campaigns that reads `leads`, a named read-only exception
 * (docs/kien-truc-backend.md, section 6.3 rule 3; CROSS_READERS in
 * test/architecture/ownership.ts): the seminar's members joined to their leads. Split into members
 * here and leads through leads.api.ts it gave the same rows but took 1.6 to 3 times as long (3,000
 * members: 4.3 ms -> 7.1 ms), so it stays one statement. Nothing else may be added to this file.
 */

/**
 * LEAD-6 + LEAD-40: live leads this person sees, as SQL over alias `l`. `next` is the first free
 * parameter number; the returned params follow on. The same filter as leads' campaign queries.
 */
function leadFilter(visible: Visible, next: number) {
  const live = 'l.deleted_at IS NULL AND l.erased_at IS NULL';
  return visible === null
    ? { where: live, params: [] as unknown[] }
    : {
        where: `${live} AND l.assigned_agent_code = ANY($${next})`,
        params: [visible] as unknown[],
      };
}

/** CMP-2: the seminar's people whose lead this person sees, latest change first. */
export function memberLeads(
  db: EntityManager,
  tenantId: string,
  campaignId: string,
  visible: Visible,
): Promise<
  {
    lead_id: string;
    full_name: string;
    assigned_agent_code: string | null;
    stage: string;
    status: MemberStatus;
    updated_at: Date;
  }[]
> {
  const filter = leadFilter(visible, 3);
  return rowsOf<{
    lead_id: string;
    full_name: string;
    assigned_agent_code: string | null;
    stage: string;
    status: MemberStatus;
    updated_at: Date;
  }>(
    db,
    `SELECT m.lead_id, l.full_name, l.assigned_agent_code, l.stage, m.status, m.updated_at
         FROM campaign_members m
         JOIN leads l ON l.tenant_id = m.tenant_id AND l.id = m.lead_id
        WHERE m.tenant_id = $1 AND m.campaign_id = $2 AND ${filter.where}
        ORDER BY m.updated_at DESC`,
    [tenantId, campaignId, ...filter.params],
  );
}
