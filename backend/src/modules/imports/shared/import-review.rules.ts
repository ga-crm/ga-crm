import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { ImportStatus } from './import.entities.js';
import type { Import } from './import.entities.js';

/**
 * Decided 11/12/2026 (owner): a lead file, or a client file (Success 02-05), that someone other than
 * the GA director or Admin checked waits for one of them before anything is written. The agent
 * tree and activity files are written by their uploader as before.
 */
export function needsReview(
  uploader: Pick<Actor, 'permissions'>,
  item: Pick<Import, 'kind' | 'scope'>,
): boolean {
  if (uploader.permissions.includes(Permission.ImportsReview)) return false;
  // A Success file with no scope holds every sheet, the client sheets among them
  return (
    item.kind === 'LEADS' || item.scope === 'CLIENTS' || item.scope === null
  );
}

/** Decided 11/12/2026: the note a refusal or a deletion carries, as the uploader reads it. */
export const REVIEW_NOTE_MAX = 1000;

/**
 * Decided 11/12/2026 (owner): the GA director or Admin can delete what a written lead or client
 * file put in, so its uploader sends it again. The agent tree and activity files cannot be undone.
 */
export function revertible(
  item: Pick<Import, 'kind' | 'scope' | 'status'>,
): boolean {
  return (
    item.status === ImportStatus.Committed &&
    (item.kind === 'LEADS' || item.scope === 'CLIENTS' || item.scope === null)
  );
}

/** The customers' products file (`SanPhamBH.xlsx`): a client import of 04_Policy_Products alone. */
export function productsOnly(file: {
  kind: string;
  scope?: string | null;
  sheets: readonly { name: string }[];
}): boolean {
  return (
    file.kind === 'SUCCESS' &&
    file.scope === 'CLIENTS' &&
    file.sheets.length > 0 &&
    file.sheets.every((sheet) => sheet.name === '04_Policy_Products')
  );
}

/**
 * Decided 11/12/2026 (owner): the products file is imported by the GA director and Admin, never by
 * a sales agent; a client file may still carry the product lines of its own contracts.
 */
export const mayImportProducts = (actor: Pick<Actor, 'permissions'>) =>
  actor.permissions.includes(Permission.ImportsReview);
