import type { EntityManager } from 'typeorm';
import { escapeLike } from '../../../common/pagination.js';
import { normalizeName } from '../../../common/normalize.js';
import type { Scope } from '../../../common/rbac.js';
import {
  and,
  or,
  positional,
  raw,
  sql,
} from '../../../core/persistence/fragment.js';
import type { Sql } from '../../../core/persistence/fragment.js';
import type { Client, Policy } from '../shared/client.entities.js';
import {
  clientQuery,
  policiesSeen,
  policyQuery,
} from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';
import type { ListContractsQueryDto } from './contract.dto.js';

/**
 * The policies (alias `p`) the contract list starts from: those the viewer sees (CUS-8), by the
 * owner's tier and by an agent on the policy.
 */
function viewWhere(reach: Reach, query: ListContractsQueryDto): Sql {
  return and(
    policiesSeen(reach),
    query.tier
      ? sql`EXISTS (SELECT 1 FROM clients h WHERE h.tenant_id = p.tenant_id
               AND h.id = p.holder_client_id AND h.tier = ${query.tier})`
      : null,
    query.agent
      ? sql`p.current_agent_codes @> ARRAY[${query.agent}]::text[]`
      : null,
  );
}

/** The search box: a name (owner or insured), a policy number or the owner's client code. */
function searchWhere(query: ListContractsQueryDto): Sql | null {
  if (!query.q) return null;
  const digits = query.q.replace(/\D/g, '');
  const name = `%${escapeLike(normalizeName(query.q))}%`;
  return or(
    sql`p.holder_name_norm LIKE ${name}`,
    sql`p.insured_name_norm LIKE ${name}`,
    digits.length >= 3 ? sql`p.policy_no LIKE ${`${digits}%`}` : null,
    digits.length >= 3
      ? sql`EXISTS (SELECT 1 FROM clients h WHERE h.tenant_id = p.tenant_id
               AND h.id = p.holder_client_id AND h.success_code LIKE ${`${digits}%`})`
      : null,
  );
}

/** The policies of the contract list and of its file: the view, narrowed by the search box. */
function contractsWhere(reach: Reach, query: ListContractsQueryDto): Sql {
  return and(viewWhere(reach, query), searchWhere(query));
}

/**
 * Decided 04/12/2026: the screen groups policies by their owner (bên mua). A policy whose owner has
 * no client record stands alone, under its own number, rather than being merged with others by name.
 */
const HOLDER_KEY = raw(
  `COALESCE(p.holder_client_id::text, 'policy:' || p.policy_no)`,
);

/**
 * One page of policy owners, by name: an owner is listed when one of their policies matches the
 * search. Returns their keys in order and how many owners match.
 */
export async function holderPage(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  query: ListContractsQueryDto,
  page: { offset: number; limit: number },
): Promise<{ keys: string[]; total: number }> {
  const where = and(
    sql`p.tenant_id = ${scope.tenantId}`,
    contractsWhere(reach, query),
  );
  const [rows, counted] = await Promise.all([
    db.query<{ key: string }[]>(
      ...positional(sql`SELECT ${HOLDER_KEY} AS key, MIN(p.holder_name_norm) AS name
        FROM policies p WHERE ${where}
        GROUP BY 1 ORDER BY name NULLS LAST, key
        OFFSET ${page.offset} LIMIT ${page.limit}`),
    ),
    db.query<{ total: number }[]>(
      ...positional(sql`SELECT COUNT(DISTINCT ${HOLDER_KEY})::int AS total
        FROM policies p WHERE ${where}`),
    ),
  ]);
  return { keys: rows.map((row) => row.key), total: counted[0]?.total ?? 0 };
}

/**
 * Every policy of these owners in the view (not only those matching the search), so an owner's
 * count is what they hold in the list, in policy number order.
 */
export function policiesOfHolders(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  query: ListContractsQueryDto,
  keys: readonly string[],
): Promise<Policy[]> {
  if (keys.length === 0) return Promise.resolve([]);
  return policyQuery(
    db,
    scope,
    and(viewWhere(reach, query), sql`${HOLDER_KEY} = ANY(${keys}::text[])`),
  )
    .orderBy('p.policyNo', 'ASC')
    .getMany();
}

/** The key `holderPage` groups this policy under. */
export const holderKeyOf = (policy: Policy): string =>
  policy.holderClientId ?? `policy:${policy.policyNo}`;

/** One page of the contract list, in policy number order, and how many policies match. */
export async function contractPage(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  query: ListContractsQueryDto,
  page: { offset: number; limit: number },
): Promise<{ policies: Policy[]; total: number }> {
  const builder = () => policyQuery(db, scope, contractsWhere(reach, query));
  const policies = await builder()
    .orderBy('p.policyNo', 'ASC')
    .offset(page.offset)
    .limit(page.limit)
    .getMany();
  return { policies, total: await builder().getCount() };
}

/** The policy owners of these policies, by id. */
export async function holdersOf(
  db: EntityManager,
  scope: Scope,
  policies: readonly Policy[],
): Promise<Map<string, Client>> {
  const ids = [
    ...new Set(policies.flatMap((policy) => policy.holderClientId ?? [])),
  ];
  if (ids.length === 0) return new Map();
  const clients = await clientQuery(
    db,
    scope,
    sql`c.id = ANY(${ids}::uuid[])`,
  ).getMany();
  return new Map(clients.map((client) => [client.id, client]));
}
