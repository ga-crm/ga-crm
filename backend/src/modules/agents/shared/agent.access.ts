import type { SelectQueryBuilder } from 'typeorm';
import { forbidden } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { Permission, Role } from '../../../common/rbac.js';
import type { Agent } from './agent.entities.js';

/** A platform account belongs to no GA, so there is no tree for it to read. */
export function scopeOf(actor: Actor): Scope {
  if (!actor.tenantId) throw forbidden();
  return { tenantId: actor.tenantId };
}

/** AGT-6 + SCOPE-2: the actor's own code and everyone below it, computed on the server. */
export function visible(builder: SelectQueryBuilder<Agent>, actor: Actor) {
  if (actor.permissions.includes(Permission.AgentsViewAll)) return builder;
  if (!actor.agentCode) return builder.andWhere('false');
  return builder.andWhere(
    '(agent.agentCode = :own OR agent.ancestors @> ARRAY[:own]::text[])',
    { own: actor.agentCode },
  );
}

/** AGT-6: date of birth and phone are for GA_HEAD and ADMIN only. */
export function seesPersonalData(actor: Actor): boolean {
  return actor.roles.includes(Role.GAD) || actor.roles.includes(Role.Admin);
}
