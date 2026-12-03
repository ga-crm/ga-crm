import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Interaction } from '../shared/lead.entities.js';

/**
 * The leads of a campaign, for the campaigns module through leads.api.ts
 * (docs/kien-truc-backend.md, section 6.3): the leads counted on a campaign, the leads of a
 * seminar, and the SEMINAR contact written on attendance (`interactions`). The seminar's member
 * list still joins `leads` in campaigns (section 12.5).
 */

/** A lead query's visibility (LEAD-6): every lead, or those of these agent codes. */
export type Visible = string[] | null;

/**
 * LEAD-6 + LEAD-40: live leads this person sees, as SQL over alias `l`. `next` is the first free
 * parameter number; the returned params follow on.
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

/** CMP-5: leads and won leads of each campaign, among those this person sees. */
export function leadCountsByCampaign(
  db: EntityManager,
  tenantId: string,
  campaignIds: string[],
  visible: Visible,
): Promise<{ campaign_id: string; leads: number; won: number }[]> {
  const filter = leadFilter(visible, 3);
  return rowsOf<{ campaign_id: string; leads: number; won: number }>(
    db,
    `SELECT l.campaign_id,
                    count(*)::int AS leads,
                    count(*) FILTER (WHERE l.care_status = 'WON')::int AS won
               FROM leads l
              WHERE l.tenant_id = $1 AND l.campaign_id = ANY($2) AND ${filter.where}
              GROUP BY l.campaign_id`,
    [tenantId, campaignIds, ...filter.params],
  );
}

/** DATA-8: whether any lead, in the bin too, points to the campaign. */
export async function campaignHasLeads(
  db: EntityManager,
  tenantId: string,
  campaignId: string,
): Promise<boolean> {
  const [used] = await rowsOf<{ used: boolean }>(
    db,
    `SELECT EXISTS (SELECT 1 FROM leads WHERE tenant_id = $1 AND campaign_id = $2) AS used`,
    [tenantId, campaignId],
  );
  return used.used;
}

/** CMP-3: the campaign's leads this person sees, counted by stage, interest and care status. */
export async function campaignFacets(
  db: EntityManager,
  tenantId: string,
  campaignId: string,
  visible: Visible,
) {
  const filter = leadFilter(visible, 3);
  const [facets] = await rowsOf<{
    stage: { _id: string | null; count: number }[];
    interest: { _id: string | null; count: number }[];
    care_status: { _id: string | null; count: number }[];
    linked: (string | null)[];
  }>(
    db,
    `WITH l AS (
           SELECT l.stage, l.interest, l.care_status, l.link_status, l.application_no
             FROM leads l
            WHERE l.tenant_id = $1 AND l.campaign_id = $2 AND ${filter.where}
         )
         SELECT
           (SELECT coalesce(jsonb_agg(jsonb_build_object('_id', stage, 'count', n)), '[]')
              FROM (SELECT stage, count(*)::int n FROM l GROUP BY stage) g) AS stage,
           (SELECT coalesce(jsonb_agg(jsonb_build_object('_id', interest, 'count', n)), '[]')
              FROM (SELECT interest, count(*)::int n FROM l GROUP BY interest) g) AS interest,
           (SELECT coalesce(jsonb_agg(jsonb_build_object('_id', care_status, 'count', n)), '[]')
              FROM (SELECT care_status, count(*)::int n FROM l GROUP BY care_status) g) AS care_status,
           -- LEAD-32: clients linked to the campaign's leads, and their applications
           (SELECT coalesce(jsonb_agg(application_no), '[]')
              FROM l WHERE link_status = 'CONFIRMED') AS linked`,
    [tenantId, campaignId, ...filter.params],
  );
  return facets;
}

/** The live leads among `ids` this person sees. */
export async function visibleLeads(
  db: EntityManager,
  tenantId: string,
  ids: string[],
  visible: Visible,
): Promise<{ id: string; assignedAgentCode: string | null }[]> {
  const filter = leadFilter(visible, 3);
  const rows = await rowsOf<{
    id: string;
    assigned_agent_code: string | null;
  }>(
    db,
    `SELECT l.id, l.assigned_agent_code FROM leads l
        WHERE l.tenant_id = $1 AND l.id = ANY($2) AND ${filter.where}`,
    [tenantId, ids, ...filter.params],
  );
  return rows.map((row) => ({
    id: row.id,
    assignedAgentCode: row.assigned_agent_code,
  }));
}

/** CMP-2: the SEMINAR contacts written on leads marked ATTENDED. */
export async function insertSeminarContacts(
  db: EntityManager,
  rows: Partial<Interaction>[],
): Promise<void> {
  await db.getRepository(Interaction).insert(rows);
}
