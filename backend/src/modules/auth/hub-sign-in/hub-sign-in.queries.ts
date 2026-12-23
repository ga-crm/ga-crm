import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

export interface HubCode {
  tenantId: string;
  userId: string;
  codeHash: string;
  codeChallenge: string;
  expiresAt: Date;
}

/** The person's newest sign-in replaces any other under way, so expired codes never pile up. */
export async function saveHubCode(
  db: EntityManager,
  code: HubCode,
): Promise<void> {
  await db.query(
    `DELETE FROM hub_sign_in_codes WHERE tenant_id = $1 AND user_id = $2`,
    [code.tenantId, code.userId],
  );
  await db.query(
    `INSERT INTO hub_sign_in_codes (tenant_id, user_id, code_hash, code_challenge, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      code.tenantId,
      code.userId,
      code.codeHash,
      code.codeChallenge,
      code.expiresAt,
    ],
  );
}

/** Single use: reading the code spends it, whatever comes next. */
export async function spendHubCode(
  db: EntityManager,
  codeHash: string,
): Promise<{ userId: string; codeChallenge: string } | undefined> {
  const [row] = await rowsOf<{
    userId: string;
    codeChallenge: string;
    live: boolean;
  }>(
    db,
    `DELETE FROM hub_sign_in_codes WHERE code_hash = $1
     RETURNING user_id AS "userId", code_challenge AS "codeChallenge", expires_at > now() AS live`,
    [codeHash],
  );
  return row?.live ? row : undefined;
}

export async function gaOf(
  db: EntityManager,
  tenantId: string,
): Promise<{ id: string; code: string; name: string }> {
  const [ga] = await rowsOf<{ id: string; code: string; name: string }>(
    db,
    `SELECT t.id, t.ga_code AS code, t.name FROM tenants t WHERE t.id = $1`,
    [tenantId],
  );
  return ga;
}
