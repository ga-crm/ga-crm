import type { EntityManager } from 'typeorm';
import { escapeLike } from '../../../common/pagination.js';
import type { Scope } from '../../../common/rbac.js';
import { User, UserStatus } from '../shared/user.entities.js';
import type { ListUsersQueryDto } from './user-directory.dto.js';

export async function listUsers(
  db: EntityManager,
  scope: Scope,
  query: ListUsersQueryDto,
): Promise<{ items: User[]; total: number }> {
  const builder = db
    .getRepository(User)
    .createQueryBuilder('user')
    .where('user.tenantId = :tenantId', { tenantId: scope.tenantId });
  if (query.role)
    builder.andWhere(':role = ANY(user.roles)', { role: query.role });
  // USER-7: archived users only appear when asked for
  if (query.status)
    builder.andWhere('user.status = :status', { status: query.status });
  else
    builder.andWhere('user.status <> :archived', {
      archived: UserStatus.Archived,
    });
  if (query.q)
    builder.andWhere(
      '(user.email ILIKE :pattern OR user.name ILIKE :pattern OR user.agentCode ILIKE :pattern)',
      { pattern: `%${escapeLike(query.q)}%` },
    );
  if (query.order) {
    const direction = query.order === 'asc' ? 'ASC' : 'DESC';
    // MongoDB put users who never signed in first when ascending; keep that order
    builder
      .orderBy(
        'user.lastLoginAt',
        direction,
        direction === 'ASC' ? 'NULLS FIRST' : 'NULLS LAST',
      )
      .addOrderBy('user.id', direction);
  } else {
    builder.orderBy('user.createdAt', 'DESC').addOrderBy('user.id', 'DESC');
  }
  const [items, total] = await builder
    .skip((query.page - 1) * query.pageSize)
    .take(query.pageSize)
    .getManyAndCount();
  return { items, total };
}
