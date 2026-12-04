import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import type { NotificationsService } from '../../notifications/notifications.api.js';
import { activeUserIdsWithRoles } from '../../users/users.api.js';
import { insertRequest } from './assignment-requests.queries.js';
import { decidersOf, requestedNotice } from './assignment-requests.rules.js';
import type { AssignmentKind } from './assignment-requests.types.js';

/**
 * Decided 27/11/2026: records an assignment for the GA director to approve, and tells every active
 * director. Runs in the caller's transaction; a plain function taking the caller's notifications,
 * so the lead and client services that ask kept their call unchanged when it moved here (G4).
 */
export async function requestAssignment(
  db: EntityManager,
  scope: Scope,
  actor: Actor,
  kind: AssignmentKind,
  recordIds: readonly string[],
  agentCode: string | null,
  notifications: NotificationsService,
  reason: string | null = null,
): Promise<string> {
  const id = await insertRequest(db, scope, {
    kind,
    recordIds,
    agentCode,
    requestedBy: actor.id,
    reason,
  });
  const directors = await activeUserIdsWithRoles(
    db,
    scope.tenantId,
    actor.id,
    decidersOf(kind),
  );
  await notifications.notifyLater(
    scope,
    directors.map((director) => director.id),
    requestedNotice(id, kind, recordIds),
    db,
  );
  return id;
}
