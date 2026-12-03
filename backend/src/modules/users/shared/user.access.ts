import { HttpStatus } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { AGENT_ROLES, Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import type { User } from './user.entities.js';
import { hasActed } from '../../audit/audit.api.js';
import { countOtherActiveHeads, findUser } from './user.queries.js';

/** ROLE-2 */
export function assertAgentCode(
  roles: readonly string[],
  agentCode?: string | null,
): void {
  if (roles.some((role) => AGENT_ROLES.includes(role as Role)) && !agentCode) {
    throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.AgentCodeRequired);
  }
}

/**
 * Decided 27/11/2026: a GA has one director, created by the Platform Admin with the GA (TENANT-2).
 * Nobody inside the GA invites a director or makes someone one.
 */
export function assertNoNewDirector(
  roles: readonly string[] | undefined,
  before: readonly string[] = [],
): void {
  if (roles?.includes(Role.GAD) && !before.includes(Role.GAD))
    throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.DirectorByPlatform);
}

/** ROLE-4: only a GA_HEAD may touch a GA_HEAD account or grant that role. */
export function assertCanManageHead(
  actor: Actor,
  ...roleSets: readonly (readonly string[] | undefined)[]
): void {
  const touchesHead = roleSets.some((roles) => roles?.includes(Role.GAD));
  if (touchesHead && !actor.roles.includes(Role.GAD)) throw forbidden();
}

/** TEN-3: a record of another tenant behaves exactly like a missing one (row-level security). */
export async function userOr404(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<User> {
  const user = await findUser(db, scope, id);
  if (!user) throw notFound();
  return user;
}

/** ROLE-5: a GA keeps at least one active GA_HEAD. */
export async function assertAnotherActiveHead(
  scope: Scope,
  user: User,
  db: EntityManager,
): Promise<void> {
  if ((await countOtherActiveHeads(db, scope, user.id)) === 0)
    throw new ApiException(HttpStatus.CONFLICT, ErrorCode.LastGaHead);
}

/**
 * USER-14: whether anything refers to this user. Every action a user takes is audited under their
 * id (AUD-3), and nobody acts without signing in, so the audit log and the last sign-in answer it.
 */
export async function hasHistory(
  scope: Scope,
  user: User,
  db: EntityManager,
): Promise<boolean> {
  if (user.lastLoginAt) return true;
  return hasActed(db, scope.tenantId, user.id);
}
