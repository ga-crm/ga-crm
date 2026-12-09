import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';

/**
 * Open question 12e: whether another account that still works holds this agent code. The open
 * leads and clients under the code are counted by their modules (UserDepartureService).
 */
export async function codeHeldElsewhere(
  db: EntityManager,
  scope: Scope,
  agentCode: string,
  userId: string,
): Promise<boolean> {
  const [work] = await rowsOf<{ held: boolean }>(
    db,
    `SELECT EXISTS (SELECT 1 FROM users a WHERE a.tenant_id = $1 AND a.agent_code = $2 AND a.id <> $3
                      AND a.status IN ('ACTIVE', 'INVITED')) AS held`,
    [scope.tenantId, agentCode, userId],
  );
  return work.held;
}

/** The active GA heads other than the one who acted. */
export function otherActiveHeads(
  db: EntityManager,
  scope: Scope,
  actorId: string,
): Promise<{ id: string }[]> {
  return rowsOf<{ id: string }>(
    db,
    `SELECT id FROM users WHERE tenant_id = $1 AND status = 'ACTIVE' AND 'GAD' = ANY(roles) AND id <> $2`,
    [scope.tenantId, actorId],
  );
}

/** Decided 09/12/2026: the accounts still in use under an agent code removed from the tree. */
export function accountsUnderCode(
  db: EntityManager,
  scope: Scope,
  agentCode: string,
  lock = false,
): Promise<{ id: string }[]> {
  return rowsOf<{ id: string }>(
    db,
    `SELECT id FROM users WHERE tenant_id = $1 AND agent_code = $2 AND status IN ('ACTIVE', 'INVITED')
      ${lock ? 'FOR UPDATE' : ''}`,
    [scope.tenantId, agentCode],
  );
}
