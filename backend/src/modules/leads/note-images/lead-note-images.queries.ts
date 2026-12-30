import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/** An image as the lead page lists it under its note. */
export interface NoteImage {
  id: string;
  width: number;
  height: number;
}

export interface StoredImage extends NoteImage {
  leadId: string;
  interactionId: string | null;
  /** Decided 26/12/2026: on the lead's description instead of a note. */
  inDescription: boolean;
  uploaderId: string;
  storageKey: string;
  thumbKey: string;
  size: number;
}

const COLUMNS = `id, lead_id AS "leadId", interaction_id AS "interactionId", in_description AS "inDescription", uploader_id AS "uploaderId",
  storage_key AS "storageKey", thumb_key AS "thumbKey", size, width, height`;

/** What decides whether one more upload goes ahead (`uploadRefusal`). */
export async function uploadState(
  db: EntityManager,
  owned: { tenantId: string; leadId: string; uploaderId: string },
  since: { burst: Date; day: Date },
): Promise<{ recent: number; daily: number; recentSince: Date | null; dailySince: Date | null; onLead: number; usedBytes: number }> {
  const [row] = await rowsOf<Record<'recent' | 'daily' | 'on_lead' | 'used', string> & Record<'recent_since' | 'daily_since', Date | null>>(
    db,
    `SELECT count(*) FILTER (WHERE uploader_id = $3 AND created_at > $4) AS recent,
            count(*) FILTER (WHERE uploader_id = $3 AND created_at > $5) AS daily,
            min(created_at) FILTER (WHERE uploader_id = $3 AND created_at > $4) AS recent_since,
            min(created_at) FILTER (WHERE uploader_id = $3 AND created_at > $5) AS daily_since,
            count(*) FILTER (WHERE lead_id = $2) AS on_lead,
            coalesce(sum(size), 0) AS used
       FROM lead_note_images WHERE tenant_id = $1`,
    [owned.tenantId, owned.leadId, owned.uploaderId, since.burst, since.day],
  );
  return {
    recent: Number(row.recent),
    daily: Number(row.daily),
    recentSince: row.recent_since,
    dailySince: row.daily_since,
    onLead: Number(row.on_lead),
    usedBytes: Number(row.used),
  };
}

/** The same photo this person already uploaded for this lead and nothing carries yet. */
export async function waitingTwin(
  db: EntityManager,
  owned: { tenantId: string; leadId: string; uploaderId: string },
  sha256: string,
): Promise<StoredImage | undefined> {
  const [row] = await rowsOf<StoredImage>(
    db,
    `SELECT ${COLUMNS} FROM lead_note_images
      WHERE tenant_id = $1 AND lead_id = $2 AND uploader_id = $3 AND sha256 = $4 AND interaction_id IS NULL AND NOT in_description
      LIMIT 1`,
    [owned.tenantId, owned.leadId, owned.uploaderId, sha256],
  );
  return row;
}

export async function insertImage(
  db: EntityManager,
  values: Omit<StoredImage, 'interactionId' | 'inDescription'> & { tenantId: string; sha256: string },
): Promise<void> {
  await db.query(
    `INSERT INTO lead_note_images (id, tenant_id, lead_id, uploader_id, storage_key, thumb_key, size, width, height, sha256)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [values.id, values.tenantId, values.leadId, values.uploaderId, values.storageKey, values.thumbKey,
      values.size, values.width, values.height, values.sha256],
  );
}

/**
 * Puts waiting images on a new note. Only this person's own uploads for this lead that nothing
 * carries yet move; the caller compares the count with what it asked for.
 */
export async function attachImages(
  db: EntityManager,
  owned: { tenantId: string; leadId: string; uploaderId: string },
  interactionId: string,
  ids: string[],
): Promise<number> {
  const rows = await rowsOf<{ id: string }>(
    db,
    `UPDATE lead_note_images SET interaction_id = $4
      WHERE tenant_id = $1 AND lead_id = $2 AND uploader_id = $3
        AND interaction_id IS NULL AND NOT in_description AND id = ANY($5::uuid[])
      RETURNING id`,
    [owned.tenantId, owned.leadId, owned.uploaderId, interactionId, ids],
  );
  return rows.length;
}

export async function findImage(
  db: EntityManager,
  tenantId: string,
  id: string,
): Promise<StoredImage | undefined> {
  const [row] = await rowsOf<StoredImage>(
    db,
    `SELECT ${COLUMNS} FROM lead_note_images WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id],
  );
  return row;
}

/** Whether this person wrote the note the lead came with, since a time. */
export async function wroteFirstNote(
  db: EntityManager,
  owned: { tenantId: string; leadId: string; uploaderId: string },
  since: Date,
): Promise<boolean> {
  const rows = await rowsOf(
    db,
    `SELECT 1 FROM interactions
      WHERE tenant_id = $1 AND lead_id = $2 AND created_by = $3 AND initial AND created_at > $4 LIMIT 1`,
    [owned.tenantId, owned.leadId, owned.uploaderId, since],
  );
  return rows.length > 0;
}

/** The images of a lead's notes, oldest first, by note. */
export async function imagesOfLead(
  db: EntityManager,
  owned: { tenantId: string; leadId: string },
): Promise<Map<string, NoteImage[]>> {
  const rows = await rowsOf<NoteImage & { interactionId: string }>(
    db,
    `SELECT id, interaction_id AS "interactionId", width, height FROM lead_note_images
      WHERE tenant_id = $1 AND lead_id = $2 AND interaction_id IS NOT NULL
      ORDER BY created_at, id`,
    [owned.tenantId, owned.leadId],
  );
  const byNote = new Map<string, NoteImage[]>();
  for (const { interactionId, ...image } of rows)
    byNote.set(interactionId, [...(byNote.get(interactionId) ?? []), image]);
  return byNote;
}

/** Removes images and returns their storage keys, for the caller to delete after the commit. */
async function removeWhere(db: EntityManager, where: string, params: unknown[]): Promise<string[]> {
  const rows = await rowsOf<{ storage_key: string; thumb_key: string }>(
    db,
    `DELETE FROM lead_note_images WHERE ${where} RETURNING storage_key, thumb_key`,
    params,
  );
  return rows.flatMap((row) => [row.storage_key, row.thumb_key]);
}

export const removeNoteImages = (db: EntityManager, tenantId: string, interactionId: string) =>
  removeWhere(db, 'tenant_id = $1 AND interaction_id = $2', [tenantId, interactionId]);

export const removeLeadImages = (db: EntityManager, tenantId: string, leadIds: string[]) =>
  removeWhere(db, 'tenant_id = $1 AND lead_id = ANY($2::uuid[])', [tenantId, leadIds]);

export const removeWaitingImages = (db: EntityManager, tenantId: string, before: Date) =>
  removeWhere(db, 'tenant_id = $1 AND interaction_id IS NULL AND NOT in_description AND created_at < $2', [tenantId, before]);

/** LEAD-40: the images of the leads the bin empties now, before ON DELETE CASCADE drops their rows. */
export const removePurgedLeadImages = (db: EntityManager, tenantId: string, before: Date) =>
  removeWhere(
    db,
    `tenant_id = $1 AND lead_id IN (SELECT id FROM leads WHERE tenant_id = $1 AND deleted_at < $2)`,
    [tenantId, before],
  );
