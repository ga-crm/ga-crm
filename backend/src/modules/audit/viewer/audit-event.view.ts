import type { AuditEvent } from '../shared/audit.entities.js';

export type AuditActor =
  | { kind: 'user'; name: string; email: string }
  | { kind: 'platform' | 'deleted' | 'system' };

export type AuditTarget =
  { kind: 'user'; name: string; email: string } | { kind: 'deleted' } | null;

/** Entities whose entityId is a user id. */
export const USER_ENTITIES = new Set(['user', 'invitation', 'password_reset']);

/**
 * UI-3: one line of the log, naming who acted and on whom. TEN-3: only names from this tenant
 * leave here; DLVN staff appear by role, not by name, and without their IP or browser.
 */
export function toAuditLine(
  event: AuditEvent,
  byId: Map<string, { name: string; email: string }>,
  staff: Set<string>,
) {
  const actorUser = event.userId ? byId.get(event.userId) : undefined;
  let actor: AuditActor;
  if (!event.userId) actor = { kind: 'system' };
  else if (actorUser)
    actor = { kind: 'user', name: actorUser.name, email: actorUser.email };
  else if (staff.has(event.userId)) actor = { kind: 'platform' };
  else actor = { kind: 'deleted' };

  let target: AuditTarget = null;
  if (event.entityId && USER_ENTITIES.has(event.entity)) {
    const targetUser = byId.get(event.entityId);
    target = targetUser
      ? { kind: 'user', name: targetUser.name, email: targetUser.email }
      : { kind: 'deleted' };
  }
  if (actor.kind === 'platform') {
    const { userId: _userId, ip: _ip, userAgent: _agent, ...rest } = event;
    return { ...rest, actor, target };
  }
  return { ...event, actor, target };
}
