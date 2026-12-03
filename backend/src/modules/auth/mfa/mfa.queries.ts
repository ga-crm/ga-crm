import type { EntityManager } from 'typeorm';

// The MFA columns live on users; the users module runs those statements (users.api.ts)

/** USER-16: the session waiting for this code opens. */
export async function openPendingSession(
  db: EntityManager,
  tokenHash: string,
  userId: string,
): Promise<void> {
  await db.query(
    `UPDATE sessions SET mfa_pending = false WHERE token_hash = $1 AND user_id = $2`,
    [tokenHash, userId],
  );
}
