import type { Role } from '../../../common/rbac.js';
import type { User } from '../shared/user.entities.js';
import type { UserDto } from './user-directory.dto.js';

/** Unset fields stay out of the JSON, as they did with MongoDB, so the API contract is unchanged. */
export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    roles: user.roles as Role[],
    agentCode: user.agentCode ?? undefined,
    status: user.status,
    lastLoginAt: user.lastLoginAt ?? undefined,
    archivedAt: user.archivedAt ?? undefined,
    archiveReason: user.archiveReason ?? undefined,
    mfaEnabled: user.mfaEnabled ?? false,
    createdAt: user.createdAt,
  };
}
