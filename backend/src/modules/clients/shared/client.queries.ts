import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import {
  and,
  namedParams,
  positional,
  raw,
  sql,
} from '../../../core/persistence/fragment.js';
import type { Sql } from '../../../core/persistence/fragment.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { insertRows } from '../../../core/persistence/upsert.js';
import {
  Application,
  Client,
  Policy,
  RecordChange,
} from './client.entities.js';
import type { Change } from './client.rules.js';

/** CUS-5: whose clients a person sees: every client of the GA, or those of these agent codes. */
export type Reach = { all: boolean; codes: string[] };

/**
 * PDP-3: clients (alias `c`) whose phone holds these digits and is shown to this reach. Since
 * 15/12/2026 everyone who sees a client's contact has the reach of it: the GA director and Admin
 * every client, anyone else the clients owned on their line (their own, or their line for a UM or
 * BM). A number never finds a client whose phone is masked (decided 03/12/2026).
 */
export const phoneSeen = (reach: Reach, digits: string): Sql =>
  reach.all
    ? sql`c.phone LIKE ${`%${digits}%`}`
    : sql`(c.phone LIKE ${`%${digits}%`} AND c.owner_agent_codes && ${reach.codes}::text[])`;

/** CUS-5: clients (alias `c`) this reach sees. */
export const clientsSeen = (reach: Reach): Sql | null =>
  reach.all ? null : sql`c.visible_agent_codes && ${reach.codes}::text[]`;

/** CUS-8: policies (alias `p`) this reach sees. */
export const policiesSeen = (reach: Reach): Sql | null =>
  reach.all ? null : sql`p.current_agent_codes && ${reach.codes}::text[]`;

/** Policies (alias `p`) naming any of these clients, in any role, ended links included. */
export const policiesNaming = (clientIds: readonly string[]): Sql =>
  sql`p.client_ids && ${[...clientIds]}::uuid[]`;

/** One client of the GA (alias `c`) by id. */
export const clientWithId = (clientId: string): Sql => sql`c.id = ${clientId}`;

/** Clients of the GA (alias `c`) matching `where`. */
export function clientQuery(db: EntityManager, scope: Scope, where: Sql) {
  const [text, params] = namedParams(
    and(sql`c.tenant_id = ${scope.tenantId}`, where),
  );
  return db.getRepository(Client).createQueryBuilder('c').where(text, params);
}

/** Policies of the GA (alias `p`) matching `where`. */
export function policyQuery(db: EntityManager, scope: Scope, where: Sql) {
  const [text, params] = namedParams(
    and(sql`p.tenant_id = ${scope.tenantId}`, where),
  );
  return db.getRepository(Policy).createQueryBuilder('p').where(text, params);
}

/** Applications of the GA (alias `a`) matching `where`. */
export function applicationQuery(db: EntityManager, scope: Scope, where: Sql) {
  const [text, params] = namedParams(
    and(sql`a.tenant_id = ${scope.tenantId}`, where),
  );
  return db
    .getRepository(Application)
    .createQueryBuilder('a')
    .where(text, params);
}

/** CUS-5: the client with this id, if this reach sees it. */
export function seenClient(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  clientId: string,
): Promise<Client | null> {
  return clientQuery(
    db,
    scope,
    and(clientWithId(clientId), clientsSeen(reach)),
  ).getOne();
}

/** CUS-5: whether this reach sees the client. */
export function countSeenClient(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  clientId: string,
): Promise<number> {
  return clientQuery(
    db,
    scope,
    and(clientWithId(clientId), clientsSeen(reach)),
  ).getCount();
}

/** CUS-8: only policies the viewer may see, with every agent and share on them. */
export function visiblePolicies(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  where: Sql,
): Promise<Policy[]> {
  return policyQuery(db, scope, and(where, policiesSeen(reach)))
    .orderBy('p.effectiveDate', 'DESC', 'NULLS LAST')
    .addOrderBy('p.policyNo', 'ASC')
    .getMany();
}

/** CUS-8: the policy with this number among those of the client that this reach sees. */
export function visibleClientPolicies(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  clientId: string,
  policyNo: string,
): Promise<Policy[]> {
  return visiblePolicies(
    db,
    scope,
    reach,
    and(sql`p.policy_no = ${policyNo}`, policiesNaming([clientId])),
  );
}

/** The people on some policies, and whether the viewer may open each one (CUS-5). */
export function peopleSeen(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  ids: readonly string[],
): Promise<{ id: string; name: string; seen: boolean }[]> {
  return rowsOf<{ id: string; name: string; seen: boolean }>(
    db,
    ...positional(
      sql`SELECT c.id, c.name, ${clientsSeen(reach) ?? raw('TRUE')} AS seen FROM clients c
           WHERE c.tenant_id = ${scope.tenantId} AND c.id = ANY(${[...ids]}::uuid[])`,
    ),
  );
}

/** IMP-21: field changes of an import, a chunk per statement (the imports module asks). */
export function insertRecordChanges(
  db: EntityManager,
  rows: readonly Record<string, unknown>[],
): Promise<void> {
  return insertRows(db, RecordChange, rows);
}

/** IMP-21, extended to hand edits (section 18.5): history rows without an import id. */
export async function recordChanges(
  db: EntityManager,
  scope: Scope,
  actor: { id: string },
  rows: Change[],
  now: Date,
): Promise<void> {
  if (rows.length === 0) return;
  await db.getRepository(RecordChange).insert(
    rows.map((row) => ({
      tenantId: scope.tenantId,
      entity: row.entity,
      entityKey: row.entityKey,
      field: row.field,
      oldValue: row.oldValue ?? null,
      newValue: row.newValue ?? null,
      changedBy: actor.id,
      changedAt: now,
    })),
  );
}
