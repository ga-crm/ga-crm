import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Invitation } from '../shared/auth.entities.js';

/** USER-4: the account a live, unused invitation is for. */
export async function liveInvitationUser(
  db: EntityManager,
  tokenHash: string,
): Promise<string | undefined> {
  const [invitation] = (await rowsOf(
    db,
    `SELECT i.user_id FROM invitations i
          WHERE i.token_hash = $1 AND i.expires_at > now() AND i.accepted_at IS NULL`,
    [tokenHash],
  )) as { user_id: string }[];
  return invitation?.user_id;
}

/** USER-4: single use, so accepting spends the invitation. */
export async function acceptInvitation(
  db: EntityManager,
  tokenHash: string,
): Promise<{ user_id: string; created_by: string | null } | undefined> {
  const [invitation] = (await rowsOf(
    db,
    `UPDATE invitations SET accepted_at = now()
            WHERE token_hash = $1 AND expires_at > now() AND accepted_at IS NULL
            RETURNING user_id, created_by`,
    [tokenHash],
  )) as { user_id: string; created_by: string | null }[];
  return invitation;
}

/** USER-3, for the users module. */
export async function insertInvitation(
  db: EntityManager,
  invitation: {
    tenantId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    createdBy: string | null;
  },
): Promise<void> {
  await db.getRepository(Invitation).insert(invitation);
}

export async function deleteInvitations(
  db: EntityManager,
  scope: Scope,
  userId: string,
): Promise<void> {
  await db
    .getRepository(Invitation)
    .delete({ tenantId: scope.tenantId, userId });
}
