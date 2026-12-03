import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Session } from '../shared/auth.entities.js';

export async function renewSession(
  db: EntityManager,
  sessionId: string,
  expiresAt: Date,
): Promise<void> {
  await db.query(`UPDATE sessions SET expires_at = $2 WHERE id = $1`, [
    sessionId,
    expiresAt,
  ]);
}

export async function insertSession(
  db: EntityManager,
  session: {
    userId: string;
    tenantId: string | null;
    tokenHash: string;
    expiresAt: Date;
    absoluteExpiresAt: Date;
    mfaPending: boolean;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO sessions (user_id, tenant_id, token_hash, expires_at, absolute_expires_at, mfa_pending)
       VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      session.userId,
      session.tenantId,
      session.tokenHash,
      session.expiresAt,
      session.absoluteExpiresAt,
      session.mfaPending,
    ],
  );
}

/** Keeps the newest `keep` sessions of a user. */
export async function pruneSessions(
  db: EntityManager,
  userId: string,
  keep: number,
): Promise<void> {
  await db.query(
    `DELETE FROM sessions WHERE id IN (
         SELECT id FROM sessions WHERE user_id = $1 ORDER BY created_at DESC OFFSET $2)`,
    [userId, keep],
  );
}

export async function deleteSessionByToken(
  db: EntityManager,
  tokenHash: string,
): Promise<void> {
  await db.query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
}

export async function deleteOtherSessions(
  db: EntityManager,
  userId: string,
  keepTokenHash: string,
): Promise<void> {
  await db.query(
    `DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2`,
    [userId, keepTokenHash],
  );
}

export async function deleteSessionsOfUser(
  db: EntityManager,
  userId: string,
): Promise<void> {
  await db.query(`DELETE FROM sessions WHERE user_id = $1`, [userId]);
}

/** USER-10, for the users module (shared/account-links.service.ts). */
export async function endSessions(
  db: EntityManager,
  userId: string,
): Promise<void> {
  await db.getRepository(Session).delete({ userId });
}

/**
 * The same conditions as SessionsService.authenticate, for many sessions in one query: the session
 * exists and has not expired or waits for its MFA code, the account is ACTIVE, the GA is active.
 * Reads the published columns of `users` and `tenants` (docs/kien-truc-backend.md, section 6.3).
 */
export function validTokenHashes(
  db: EntityManager,
  hashes: string[],
): Promise<{ token_hash: string }[]> {
  return rowsOf<{ token_hash: string }>(
    db,
    `SELECT s.token_hash
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN tenants t ON t.id = u.tenant_id
      WHERE s.token_hash = ANY($1::text[])
        AND s.expires_at > now()
        AND NOT s.mfa_pending
        AND u.status = 'ACTIVE'
        AND (u.tenant_id IS NULL OR t.status = 'active')`,
    [hashes],
  );
}
