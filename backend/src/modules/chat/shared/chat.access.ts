import { HttpStatus } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { userStatuses } from '../../users/users.api.js';
import { membershipRow } from './chat.queries.js';
import type { Membership } from './chat.types.js';

/** Chat is inside a GA: platform staff have none. */
export function chatScope(actor: Actor): Scope {
  if (!actor.tenantId) throw forbidden();
  return { tenantId: actor.tenantId };
}

/** TEN-3: a conversation the user is not a current member of (or of another GA) looks missing. */
export async function membershipOf(
  db: EntityManager,
  id: string,
  userId: string,
): Promise<Membership> {
  if (!isId(id)) throw notFound();
  const row = await membershipRow(db, id, userId);
  if (!row) throw notFound();
  return row;
}

/** K1: the people exist in this GA (else 404) and can sign in (else chat_member_inactive). */
export async function assertActive(
  db: EntityManager,
  tenantId: string,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  if (!ids.every(isId)) throw notFound();
  const rows = await userStatuses(db, tenantId, ids);
  if (rows.length !== new Set(ids).size) throw notFound();
  if (rows.some((row) => row.status !== 'ACTIVE'))
    throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ChatMemberInactive);
}
