import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { QuickNoteView } from './notebook.dto.js';

/** One person's notes in their GA. */
export interface Owner {
  tenantId: string;
  userId: string;
}

/** The notes changed last first. */
export function ownNotes(
  db: EntityManager,
  owner: Owner,
  limit: number,
): Promise<QuickNoteView[]> {
  return rowsOf<QuickNoteView>(
    db,
    `SELECT id, body, created_at AS "createdAt", updated_at AS "updatedAt" FROM quick_notes
      WHERE tenant_id = $1 AND user_id = $2 ORDER BY updated_at DESC, id DESC LIMIT $3`,
    [owner.tenantId, owner.userId, limit],
  );
}

/** How many notes the person keeps; locks their notebook so two saves cannot both pass the limit. */
export async function lockedCount(
  db: EntityManager,
  owner: Owner,
): Promise<number> {
  await db.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [
    `quick_notes:${owner.userId}`,
  ]);
  const [row] = await rowsOf<{ count: string }>(
    db,
    `SELECT count(*) AS count FROM quick_notes WHERE tenant_id = $1 AND user_id = $2`,
    [owner.tenantId, owner.userId],
  );
  return Number(row?.count ?? 0);
}

export async function insertNote(
  db: EntityManager,
  owner: Owner,
  body: string,
): Promise<string> {
  const [row] = await rowsOf<{ id: string }>(
    db,
    `INSERT INTO quick_notes (tenant_id, user_id, body) VALUES ($1, $2, $3) RETURNING id`,
    [owner.tenantId, owner.userId, body],
  );
  return row.id;
}

/** Changes the person's own note; false when it is not theirs or does not exist. */
export async function updateNote(
  db: EntityManager,
  owner: Owner,
  id: string,
  body: string,
): Promise<boolean> {
  const rows = await rowsOf<{ id: string }>(
    db,
    `UPDATE quick_notes SET body = $4, updated_at = now()
      WHERE tenant_id = $1 AND user_id = $2 AND id = $3 RETURNING id`,
    [owner.tenantId, owner.userId, id, body],
  );
  return rows.length > 0;
}

/** Removes the person's own note; false when it is not theirs or does not exist. */
export async function deleteNote(
  db: EntityManager,
  owner: Owner,
  id: string,
): Promise<boolean> {
  const rows = await rowsOf<{ id: string }>(
    db,
    `DELETE FROM quick_notes WHERE tenant_id = $1 AND user_id = $2 AND id = $3 RETURNING id`,
    [owner.tenantId, owner.userId, id],
  );
  return rows.length > 0;
}
