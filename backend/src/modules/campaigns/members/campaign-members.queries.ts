import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { MemberStatus } from '../shared/campaign.entities.js';

/** DATA-8: whether any seminar member points to the campaign. */
export async function campaignHasMembers(
  db: EntityManager,
  tenantId: string,
  campaignId: string,
): Promise<boolean> {
  const [used] = await rowsOf<{ used: boolean }>(
    db,
    `SELECT EXISTS (SELECT 1 FROM campaign_members WHERE tenant_id = $1 AND campaign_id = $2)
             AS used`,
    [tenantId, campaignId],
  );
  return used.used;
}

/** CMP-2: the status each of these leads already has in the seminar. */
export function memberStatuses(
  db: EntityManager,
  tenantId: string,
  campaignId: string,
  leadIds: string[],
): Promise<{ lead_id: string; status: MemberStatus }[]> {
  return rowsOf<{ lead_id: string; status: MemberStatus }>(
    db,
    `SELECT lead_id, status FROM campaign_members
          WHERE tenant_id = $1 AND campaign_id = $2 AND lead_id = ANY($3)`,
    [tenantId, campaignId, leadIds],
  );
}

/** CMP-2: these leads join the seminar with a status, or take it if already there. */
export async function upsertMembers(
  db: EntityManager,
  values: {
    tenantId: string;
    campaignId: string;
    leadIds: string[];
    status: MemberStatus;
    updatedBy: string;
    updatedAt: Date;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO campaign_members (tenant_id, campaign_id, lead_id, status, updated_by, updated_at)
         SELECT $1, $2, lead_id, $4, $5, $6 FROM unnest($3::uuid[]) AS lead_id
         ON CONFLICT (tenant_id, campaign_id, lead_id) DO UPDATE
           SET status = EXCLUDED.status, updated_by = EXCLUDED.updated_by,
               updated_at = EXCLUDED.updated_at`,
    [
      values.tenantId,
      values.campaignId,
      values.leadIds,
      values.status,
      values.updatedBy,
      values.updatedAt,
    ],
  );
}

/** CMP-2: one lead's place in the seminar, locked for the change. */
export async function lockMember(
  db: EntityManager,
  tenantId: string,
  campaignId: string,
  leadId: string,
): Promise<{ id: string; status: MemberStatus } | undefined> {
  const [member] = await rowsOf<{ id: string; status: MemberStatus }>(
    db,
    `SELECT id, status FROM campaign_members
          WHERE tenant_id = $1 AND campaign_id = $2 AND lead_id = $3
          FOR UPDATE`,
    [tenantId, campaignId, leadId],
  );
  return member;
}

export async function setMemberStatus(
  db: EntityManager,
  tenantId: string,
  memberId: string,
  change: { status: MemberStatus; updatedBy: string; updatedAt: Date },
): Promise<void> {
  await db.query(
    `UPDATE campaign_members SET status = $3, updated_by = $4, updated_at = $5
          WHERE tenant_id = $1 AND id = $2`,
    [tenantId, memberId, change.status, change.updatedBy, change.updatedAt],
  );
}
