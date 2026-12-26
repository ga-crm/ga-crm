import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { NoteImage } from './lead-note-images.queries.js';

type Owned = { tenantId: string; leadId: string };

/** Decided 26/12/2026: the images of a lead's description, oldest first. */
export function descriptionImages(db: EntityManager, owned: Owned): Promise<NoteImage[]> {
  return rowsOf<NoteImage>(
    db,
    `SELECT id, width, height FROM lead_note_images
      WHERE tenant_id = $1 AND lead_id = $2 AND in_description
      ORDER BY created_at, id`,
    [owned.tenantId, owned.leadId],
  );
}

/**
 * Puts waiting images on the description. Only this person's own uploads for this lead that nothing
 * carries yet move; the caller compares the count with what it asked for.
 */
export async function describeWithImages(
  db: EntityManager,
  owned: Owned & { uploaderId: string },
  ids: string[],
): Promise<number> {
  const rows = await rowsOf<{ id: string }>(
    db,
    `UPDATE lead_note_images SET in_description = true
      WHERE tenant_id = $1 AND lead_id = $2 AND uploader_id = $3
        AND interaction_id IS NULL AND NOT in_description AND id = ANY($4::uuid[])
      RETURNING id`,
    [owned.tenantId, owned.leadId, owned.uploaderId, ids],
  );
  return rows.length;
}

/** Takes images off the description; returns their storage keys, to delete after the commit. */
export async function removeDescriptionImages(
  db: EntityManager,
  owned: Owned,
  ids: string[],
): Promise<string[]> {
  const rows = await rowsOf<{ storage_key: string; thumb_key: string }>(
    db,
    `DELETE FROM lead_note_images
      WHERE tenant_id = $1 AND lead_id = $2 AND in_description AND id = ANY($3::uuid[])
      RETURNING storage_key, thumb_key`,
    [owned.tenantId, owned.leadId, ids],
  );
  return rows.flatMap((row) => [row.storage_key, row.thumb_key]);
}
