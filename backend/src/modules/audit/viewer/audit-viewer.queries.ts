import type { EntityManager } from 'typeorm';
import { escapeLike } from '../../../common/pagination.js';
import { AuditEvent } from '../shared/audit.entities.js';
import type { ListAuditQueryDto } from './audit.dto.js';

/**
 * AUD-5: a page of a tenant's audit log. Row-level security keeps every lookup inside the
 * tenant. `peopleIds`, when the search names an email or a role, are the people it matched
 * (AuditPeople.matching). The IP search reads the published `users.id` (section 6.3).
 */
export function auditPage(
  db: EntityManager,
  tenantId: string,
  query: ListAuditQueryDto,
  peopleIds?: string[],
): Promise<[AuditEvent[], number]> {
  const builder = db
    .getRepository(AuditEvent)
    .createQueryBuilder('event')
    .where('event.tenantId = :tenantId', { tenantId });
  if (query.userId)
    builder.andWhere('event.userId = :userId', { userId: query.userId });
  // TEN-3: only this tenant's people, so DLVN staff and other GAs cannot be found this way
  if (peopleIds) builder.andWhere('event.userId = ANY(:peopleIds)', { peopleIds });
  if (query.ip) {
    builder.andWhere('event.ip LIKE :ip', {
      ip: `%${escapeLike(query.ip)}%`,
    });
    // DLVN staff IPs are hidden from this list, so searching must not confirm them either.
    // Their accounts are invisible here, so "acted by someone of this GA" excludes them.
    if (!query.email && !query.role)
      builder.andWhere(
        '(event.userId IS NULL OR event.userId IN (SELECT u.id FROM users u))',
      );
  }
  if (query.action)
    builder.andWhere('event.action = :action', { action: query.action });
  if (query.entity)
    builder.andWhere('event.entity = :entity', { entity: query.entity });
  if (query.from) builder.andWhere('event.at >= :from', { from: query.from });
  if (query.to) builder.andWhere('event.at <= :to', { to: query.to });

  const direction = query.order === 'asc' ? 'ASC' : 'DESC';
  return builder
    .orderBy('event.at', direction)
    .addOrderBy('event.id', direction)
    .skip((query.page - 1) * query.pageSize)
    .take(query.pageSize)
    .getManyAndCount();
}
