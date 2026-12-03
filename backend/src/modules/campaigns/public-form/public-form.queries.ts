import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Campaign } from '../shared/campaign.entities.js';

/** CMP-4: the campaign whose form has this slug, in any GA (platform connection). */
export function campaignBySlug(
  db: EntityManager,
  slug: string,
): Promise<Campaign | null> {
  return db
    .getRepository(Campaign)
    .createQueryBuilder('campaign')
    .where("campaign.publicForm ->> 'slug' = :slug", { slug })
    .getOne();
}

/**
 * CMP-4: counts one use of a key, which lives until `expiresAt`, and returns the count. What
 * MongoDB's TTL did: expired counters go first.
 */
export async function countFormHit(
  db: EntityManager,
  tenantId: string,
  key: string,
  now: Date,
  expiresAt: Date,
): Promise<number> {
  await db.query(
    `DELETE FROM form_hits WHERE tenant_id = $1 AND expires_at < $2`,
    [tenantId, now],
  );
  const [hit] = await rowsOf<{ count: number }>(
    db,
    `INSERT INTO form_hits (tenant_id, key, count, expires_at)
         VALUES ($1, $2, 1, $3)
         ON CONFLICT (tenant_id, key) DO UPDATE SET count = form_hits.count + 1
         RETURNING count`,
    [tenantId, key, expiresAt],
  );
  return hit.count;
}
