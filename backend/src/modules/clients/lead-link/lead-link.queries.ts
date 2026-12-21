import type { EntityManager } from 'typeorm';
import { normalizeName } from '../../../common/normalize.js';
import { escapeLike } from '../../../common/pagination.js';
import type { Scope } from '../../../common/rbac.js';
import { and, or, sql } from '../../../core/persistence/fragment.js';
import type { Sql } from '../../../core/persistence/fragment.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { Application, Client, Policy } from '../shared/client.entities.js';
import {
  applicationQuery,
  clientQuery,
  clientsSeen,
  phoneSeen,
  policiesNaming,
  policiesSeen,
  policyQuery,
} from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';

/*
 * The client side of linking a lead (LEAD-32 to LEAD-34). The link is written on the lead, through
 * the functions leads.api.ts exports; campaign names come through CampaignStoreService. The one
 * read of `leads` (the suggestions) is in link-suggestions.queries.ts.
 */

/**
 * LEAD-32: the clients a lead may be linked to: in scope of the agent the lead is assigned to
 * (or of the person, for an unassigned lead), and never outside the person's own scope.
 */
export function linkScope(
  reach: Reach,
  lead: { assignedAgentCode: string | null },
): Sql {
  return and(
    clientsSeen(reach),
    lead.assignedAgentCode &&
      sql`${lead.assignedAgentCode}::text = ANY(c.visible_agent_codes)`,
  );
}

/** LEAD-32: what a search finds, or without one the clients with the lead's name or phone. */
export function suggestionMatch(
  reach: Reach,
  lead: { nameNorm: string; phone: string },
  search: string | undefined,
): Sql {
  if (search) {
    const digits = search.replace(/\D/g, '');
    const name = sql`c.name_norm LIKE ${`%${escapeLike(normalizeName(search))}%`}`;
    return digits.length >= 3
      ? or(
          name,
          // A policy number finds everyone on it (decided 25/11/2026)
          sql`EXISTS (SELECT 1 FROM policies p
                       WHERE p.tenant_id = c.tenant_id AND p.client_ids @> ARRAY[c.id]
                         AND p.policy_no LIKE ${`${digits}%`})`,
          // A number finds only clients whose phone the person sees (PDP-3)
          phoneSeen(reach, digits),
        )
      : name;
  }
  return or(sql`c.name_norm = ${lead.nameNorm}`, sql`c.phone = ${lead.phone}`);
}

/** CUS-13: the applications of these clients that this reach sees. */
export function seenApplications(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  ids: readonly string[],
): Promise<Application[]> {
  return applicationQuery(
    db,
    scope,
    and(
      sql`a.client_id = ANY(${ids}::uuid[])`,
      !reach.all && sql`a.agent_code = ANY(${reach.codes}::text[])`,
    ),
  ).getMany();
}

/** CUS-8: the policies naming these clients that this reach sees. */
export function seenPolicies(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  ids: readonly string[],
): Promise<Policy[]> {
  return policyQuery(
    db,
    scope,
    and(policiesNaming(ids), policiesSeen(reach)),
  ).getMany();
}

/** LEAD-32: the client, if the lead may be linked to it. */
export function linkableClient(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  lead: { assignedAgentCode: string | null },
  clientId: string,
): Promise<Client | null> {
  return clientQuery(
    db,
    scope,
    and(linkScope(reach, lead), sql`c.id = ${clientId}`),
  ).getOne();
}

/** LEAD-32: whether the application is the client's. */
export function countClientApplication(
  db: EntityManager,
  scope: Scope,
  applicationNo: string,
  clientId: string,
): Promise<number> {
  return applicationQuery(
    db,
    scope,
    sql`a.application_no = ${applicationNo} AND a.client_id = ${clientId}`,
  ).getCount();
}

/** The client's name, for the lead history (decided 25/11/2026). */
export function clientName(
  db: EntityManager,
  scope: Scope,
  clientId: string,
): Promise<{ name: string }[]> {
  return rowsOf<{ name: string }>(
    db,
    `SELECT name FROM clients WHERE tenant_id = $1 AND id = $2`,
    [scope.tenantId, clientId],
  );
}

/** LEAD-33: every application of these clients. */
export function applicationsOf(
  db: EntityManager,
  scope: Scope,
  ids: readonly string[],
): Promise<Application[]> {
  return applicationQuery(
    db,
    scope,
    sql`a.client_id = ANY(${ids}::uuid[])`,
  ).getMany();
}

/** LEAD-33: every policy naming these clients. */
export function policiesOf(
  db: EntityManager,
  scope: Scope,
  ids: readonly string[],
): Promise<Policy[]> {
  return policyQuery(db, scope, policiesNaming(ids)).getMany();
}

/** Decided 21/12/2026: the status a policy has, or null when it has none (or no such number). */
export async function policyStatusOf(
  db: EntityManager,
  scope: Scope,
  policyNo: string,
): Promise<string | null> {
  const [row] = await rowsOf<{ status: string | null }>(
    db,
    `SELECT status FROM policies WHERE tenant_id = $1 AND policy_no = $2`,
    [scope.tenantId, policyNo],
  );
  return row?.status ?? null;
}
