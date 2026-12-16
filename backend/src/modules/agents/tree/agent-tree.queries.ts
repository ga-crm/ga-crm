import type { EntityManager, SelectQueryBuilder } from 'typeorm';
import { normalizeName } from '../../../common/normalize.js';
import { escapeLike } from '../../../common/pagination.js';
import type { Scope } from '../../../common/rbac.js';
import { STOPPED_AGENT_STATUS } from '../shared/agent.constants.js';
import { Agent } from '../shared/agent.entities.js';
import type { ListAgentsQueryDto } from './agent-tree.dto.js';

/**
 * The agents of the GA, to narrow down with `visible` (agent.access.ts). An agent removed from the
 * tree is not one of them (decided 09/12/2026); history still finds their name (`agentNames`).
 */
export function agentsOf(
  db: EntityManager,
  scope: Scope,
): SelectQueryBuilder<Agent> {
  return db
    .getRepository(Agent)
    .createQueryBuilder('agent')
    .where('agent.tenantId = :tenantId AND agent.removedAt IS NULL', {
      tenantId: scope.tenantId,
    });
}

/** One page of the agent directory, searched by code or name (DATA-5). */
export function agentPage(
  builder: SelectQueryBuilder<Agent>,
  query: ListAgentsQueryDto,
): Promise<[Agent[], number]> {
  if (query.rank) builder.andWhere('agent.rank = :rank', { rank: query.rank });
  if (query.status)
    builder.andWhere('agent.status = :status', { status: query.status });
  if (query.q)
    builder.andWhere(
      '(agent.agentCode LIKE :code OR agent.nameNorm LIKE :name)',
      {
        code: `%${escapeLike(query.q)}%`,
        name: `%${escapeLike(normalizeName(query.q))}%`,
      },
    );
  return builder
    .orderBy('agent.agentCode', 'ASC')
    .skip((query.page - 1) * query.pageSize)
    .take(query.pageSize)
    .getManyAndCount();
}

/** The fields of the tree screen, for every agent the builder covers. */
export function treeAgents(
  builder: SelectQueryBuilder<Agent>,
): Promise<Agent[]> {
  return builder
    .select([
      'agent.agentCode',
      'agent.name',
      'agent.rank',
      'agent.managerCode',
      'agent.ancestors',
      'agent.depth',
      'agent.status',
    ])
    .orderBy('agent.agentCode', 'ASC')
    .getMany();
}

export function agentWithCode(
  builder: SelectQueryBuilder<Agent>,
  code: string,
): Promise<Agent | null> {
  return builder.andWhere('agent.agentCode = :code', { code }).getOne();
}

/** Names for history and lists, removed agents included; `onTree` leaves them out (09/12/2026). */
export async function agentNames(
  db: EntityManager,
  tenantId: string,
  codes: string[],
  onTree = false,
): Promise<{ agent_code: string; name: string }[]> {
  return (await db.query(
    `SELECT agent_code, name FROM agents WHERE tenant_id = $1 AND agent_code = ANY($2::text[])
        ${onTree ? 'AND removed_at IS NULL' : ''}`,
    [tenantId, codes],
  )) as { agent_code: string; name: string }[];
}

/** SCOPE-2: the agent codes under this one in the tree. */
export async function downlineCodes(
  db: EntityManager,
  tenantId: string | null,
  agentCode: string,
): Promise<{ agent_code: string }[]> {
  return (await db.query(
    `SELECT agent_code FROM agents WHERE tenant_id = $1 AND ancestors @> ARRAY[$2]::text[]`,
    [tenantId, agentCode],
  )) as { agent_code: string }[];
}

/**
 * AGT-3: the last ancestor is the direct manager. Not `manager_code`, which may name a manager not
 * loaded yet or one on a cycle.
 */
export async function directManagerCode(
  db: EntityManager,
  tenantId: string,
  agentCode: string,
): Promise<string | null> {
  const [row] = (await db.query(
    `SELECT ancestors[cardinality(ancestors)] AS manager FROM agents
      WHERE tenant_id = $1 AND agent_code = $2`,
    [tenantId, agentCode],
  )) as { manager: string | null }[];
  return row?.manager ?? null;
}

/**
 * Decided 16/12/2026 (owner): every manager above an agent on the tree, nearest last (AGT-3).
 */
export async function managerCodes(
  db: EntityManager,
  tenantId: string,
  agentCode: string,
): Promise<string[]> {
  const [row] = (await db.query(
    `SELECT ancestors FROM agents WHERE tenant_id = $1 AND agent_code = $2`,
    [tenantId, agentCode],
  )) as { ancestors: string[] | null }[];
  return row?.ancestors ?? [];
}

/** LEAD-23: agents still working here; `codes` limits it to a line (open question 4). */
export async function pickerAgents(
  db: EntityManager,
  scope: Scope,
  q?: string,
  codes?: string[],
): Promise<{ agentCode: string; name: string; rank: string }[]> {
  const builder = db
    .getRepository(Agent)
    .createQueryBuilder('agent')
    .select(['agent.agentCode', 'agent.name', 'agent.rank'])
    .where(
      'agent.tenantId = :tenantId AND agent.status <> :stopped AND agent.removedAt IS NULL',
      {
        tenantId: scope.tenantId,
        stopped: STOPPED_AGENT_STATUS,
      },
    );
  if (codes) builder.andWhere('agent.agentCode = ANY(:codes)', { codes });
  if (q)
    builder.andWhere(
      '(agent.agentCode LIKE :code OR agent.nameNorm LIKE :name)',
      {
        code: `%${escapeLike(q)}%`,
        name: `%${escapeLike(normalizeName(q))}%`,
      },
    );
  return builder
    .orderBy('agent.nameNorm', 'ASC')
    .limit(5000)
    .getMany()
    .then((rows) =>
      rows.map(({ agentCode, name, rank }) => ({ agentCode, name, rank })),
    );
}

export interface StoredPosition {
  agentCode: string;
  managerCode: string | null;
  ancestors: string[];
  depth: number;
}

/** AGT-3: every agent of the GA with their stored place on the tree. */
export async function storedPositions(
  db: EntityManager,
  tenantId: string,
): Promise<StoredPosition[]> {
  return (await db.query(
    `SELECT agent_code AS "agentCode", manager_code AS "managerCode", ancestors, depth
       FROM agents WHERE tenant_id = $1 AND removed_at IS NULL`,
    [tenantId],
  )) as StoredPosition[];
}

/** AGT-3: one statement for every moved agent. */
export async function movePositions(
  db: EntityManager,
  tenantId: string,
  moved: { code: string; ancestors: string[]; depth: number }[],
): Promise<void> {
  await db.query(
    `UPDATE agents a SET ancestors = m.ancestors, depth = m.depth
       FROM jsonb_to_recordset($2::jsonb) AS m(code text, ancestors text[], depth int)
      WHERE a.tenant_id = $1 AND a.agent_code = m.code`,
    [tenantId, JSON.stringify(moved)],
  );
}
