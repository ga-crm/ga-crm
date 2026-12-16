import type { EntityManager } from 'typeorm';
import { normalizeName } from '../../../common/normalize.js';
import { escapeLike } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { and, or, sql } from '../../../core/persistence/fragment.js';
import type { Sql } from '../../../core/persistence/fragment.js';
import type { Client, Policy } from '../shared/client.entities.js';
import {
  clientQuery,
  clientsSeen,
  phoneSeen,
  policiesSeen,
  policyQuery,
} from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';

/** CUS-5 + CUS-7: the clients in scope, narrowed by "Khách hàng của" (ownership). */
export function listScope(
  actor: Actor,
  reach: Reach,
  agents: string | undefined,
): Sql {
  // CUS-7: "Khách hàng của" filters by ownership. Decided 29/11/2026: the GA director and Admin,
  // who see every client, start from all of them; MINE narrows to their own. Anyone else starts
  // from their own book; since 15/12/2026 a line manager may ask for their line (ALL, or agents).
  const wanted =
    agents === 'ALL'
      ? null
      : agents === 'MINE'
        ? actor.agentCode
          ? [actor.agentCode]
          : []
        : agents
          ? agents.split(',')
          : reach.all || !actor.agentCode
            ? null
            : [actor.agentCode];
  const allowed = wanted
    ? reach.all
      ? wanted
      : wanted.filter((code) => reach.codes.includes(code))
    : null;
  return and(
    clientsSeen(reach),
    allowed && sql`c.owner_agent_codes && ${allowed}::text[]`,
  );
}

/** CUS-14: a name, a policy number or phone digits; null when nothing is searched. */
export function clientSearch(reach: Reach, q: string | undefined): Sql | null {
  if (!q) return null;
  const name = sql`c.name_norm LIKE ${`%${escapeLike(normalizeName(q))}%`}`;
  const digits = q.replace(/\D/g, '');
  return digits.length >= 3
    ? or(
        name,
        // Decided 25/11/2026: a policy number lists everyone on that policy
        sql`EXISTS (SELECT 1 FROM policies p
                     WHERE p.tenant_id = c.tenant_id AND p.client_ids @> ARRAY[c.id]
                       AND p.policy_no LIKE ${`${digits}%`})`,
        // A number finds only the clients whose phone the person sees (PDP-3)
        phoneSeen(reach, digits),
      )
    : name;
}

/** CUS-14: one tier. */
export const tierIs = (tier: string): Sql => sql`c.tier = ${tier}`;

/** CUS-14: one page of the clients, by name. */
export function listPage(
  db: EntityManager,
  scope: Scope,
  where: Sql,
  page: number,
  pageSize: number,
): Promise<[Client[], number]> {
  return clientQuery(db, scope, where)
    .orderBy('c.nameNorm', 'ASC')
    .addOrderBy('c.id', 'ASC')
    .skip((page - 1) * pageSize)
    .take(pageSize)
    .getManyAndCount();
}

/** SIG-1: how many clients match. */
export function countListed(
  db: EntityManager,
  scope: Scope,
  where: Sql,
): Promise<number> {
  return clientQuery(db, scope, where).getCount();
}

/** SIG-1: the birthday tab is the month of birth. */
export const bornInMonth = (month: number): Sql =>
  sql`c.birth_month = ${month}`;

/** SIG-1: the policies (alias `p`) behind the premium, debt and maturity tabs. */
export function signalPolicyFilter(
  signal: 'due' | 'debt' | 'maturity',
  today: string,
  window: { dueUntil: string; maturityUntil: string },
): Sql {
  if (signal === 'due')
    return sql`p.premium_due_date BETWEEN ${today}::date AND ${window.dueUntil}::date`;
  if (signal === 'debt')
    return sql`(p.unpaid_premium_vnd > 0 OR p.apl_debt_vnd > 0)`;
  return sql`p.maturity_date BETWEEN ${today}::date AND ${window.maturityUntil}::date`;
}

/** Policies (alias `p`) with one of these statuses. */
export const statusIn = (statuses: readonly string[]): Sql =>
  sql`p.status = ANY(${statuses}::text[])`;

/** The statuses of the policies this reach sees. Success writes them as free text. */
export async function policyStatuses(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
): Promise<string[]> {
  return (
    await policyQuery(db, scope, and(policiesSeen(reach)))
      .select('DISTINCT p.status', 'status')
      .getRawMany<{ status: string }>()
  ).map((row) => row.status);
}

/** SIG-1: the policies this reach sees that a tab looks at. */
export function signalPolicies(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  filter: Sql,
): Promise<Policy[]> {
  return policyQuery(db, scope, and(filter, policiesSeen(reach)))
    .select(['p.id', 'p.status', 'p.clients'])
    .getMany();
}

/** SIG-1: the clients a tab gathers; a lapse also counts what Success reports on the client. */
export function signalClients(ids: readonly string[], lapsed: boolean): Sql {
  const byId = sql`c.id = ANY(${[...ids]}::uuid[])`;
  return lapsed ? or(byId, sql`c.lapsed_policies > 0`) : byId;
}

/** Decided 16/12/2026 (owner): the clients a notice names; none when it names none. */
export function clientIdIn(ids: readonly string[]): Sql {
  return sql`c.id = ANY(${[...ids]}::uuid[])`;
}
