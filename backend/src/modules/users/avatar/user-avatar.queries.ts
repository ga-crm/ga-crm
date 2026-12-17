import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/** The photo of a person of the GA, if they have one. */
export async function avatarOf(
  db: EntityManager,
  tenantId: string,
  userId: string,
): Promise<{ key: string } | undefined> {
  const [row] = await rowsOf<{ key: string }>(
    db,
    `SELECT avatar_key AS key FROM users
      WHERE tenant_id = $1 AND id = $2 AND avatar_key IS NOT NULL`,
    [tenantId, userId],
  );
  return row;
}

/** When the person's photo last changed; null without one. */
export async function avatarStamp(
  db: EntityManager,
  userId: string,
): Promise<string | null> {
  const [row] = await rowsOf<{ at: Date | null }>(
    db,
    `SELECT avatar_at AS at FROM users WHERE id = $1 AND avatar_key IS NOT NULL`,
    [userId],
  );
  return row?.at ? row.at.toISOString() : null;
}

/** Sets or clears the person's photo; returns the key it replaces, to delete afterwards. */
export async function replaceAvatar(
  db: EntityManager,
  tenantId: string,
  userId: string,
  key: string | null,
): Promise<string | null> {
  const [row] = await rowsOf<{ previous: string | null }>(
    db,
    `UPDATE users u SET avatar_key = $3, avatar_at = CASE WHEN $3::text IS NULL THEN NULL ELSE now() END
       FROM (SELECT avatar_key AS previous FROM users WHERE tenant_id = $1 AND id = $2 FOR UPDATE) old
      WHERE u.tenant_id = $1 AND u.id = $2
      RETURNING old.previous`,
    [tenantId, userId, key],
  );
  return row?.previous ?? null;
}

/**
 * When each of these people of the GA last changed their photo; people without one are left out.
 * For other modules that show people (chat), in one statement for a whole list.
 */
export async function avatarStamps(
  db: EntityManager,
  tenantId: string,
  userIds: string[],
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const rows = await rowsOf<{ id: string; at: Date }>(
    db,
    `SELECT id, avatar_at AS at FROM users
      WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND avatar_key IS NOT NULL`,
    [tenantId, [...new Set(userIds)]],
  );
  return new Map(rows.map((row) => [row.id, row.at.toISOString()]));
}
