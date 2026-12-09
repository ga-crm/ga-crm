import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { insertRows, updateRows } from '../../../core/persistence/upsert.js';
import { Agent } from '../shared/agent.entities.js';

type Row = Record<string, unknown>;

/** The agents of the GA, as the agent sheet's plan compares them. */
export function agentsOfTenant(
  db: EntityManager,
  tenantId: string,
): Promise<Agent[]> {
  return db.getRepository(Agent).findBy({ tenantId });
}

/** Every agent code on the GA's tree; agents removed from it are not (decided 09/12/2026). */
export async function agentCodesOf(
  db: EntityManager,
  tenantId: string,
): Promise<string[]> {
  return (
    await rowsOf<{ agent_code: string }>(
      db,
      `SELECT agent_code FROM agents WHERE tenant_id = $1 AND removed_at IS NULL`,
      [tenantId],
    )
  ).map((row) => row.agent_code);
}

export function insertAgents(
  db: EntityManager,
  rows: readonly Row[],
): Promise<void> {
  return insertRows(db, Agent, rows);
}

/** Stored agents, by agent code. */
export function updateAgents(
  db: EntityManager,
  tenantId: string,
  rows: readonly Row[],
): Promise<void> {
  return updateRows(db, Agent, tenantId, 'agentCode', rows);
}

/** Every agent the file mentions was seen in it, changed or not. */
export async function markAgentsSeen(
  db: EntityManager,
  tenantId: string,
  codes: string[],
  now: Date,
): Promise<void> {
  await db.query(
    `UPDATE agents SET last_seen_at = $3 WHERE tenant_id = $1 AND agent_code = ANY($2::text[])`,
    [tenantId, codes, now],
  );
}
