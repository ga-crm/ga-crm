import { ownerDb } from './owner-db.js';

/**
 * Decided 20/12/2026 (owner): a lead moves past "Mới" only once a contact is logged. Tests about
 * something else stand for that care entry here, as its agent's last contact.
 */
export async function logContact(...leadIds: string[]): Promise<void> {
  await ownerDb().query(
    'UPDATE leads SET last_contact_at = coalesce(last_contact_at, now()) WHERE id = ANY($1)',
    [leadIds],
  );
}
