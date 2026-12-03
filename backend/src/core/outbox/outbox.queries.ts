import type { EntityManager } from 'typeorm';
import { rowsOf } from '../persistence/sql.js';

/** An outbox row as the relay hands it on: ids only (section 5.4). */
export interface OutboxMessageData {
  /** The bigint id as text, so it survives JSON. */
  id: string;
  tenantId: string;
  topic: string;
  payload: Record<string, unknown>;
}

/**
 * Section 5.4: takes the oldest waiting rows of the given topics and marks them relayed, in the
 * caller's transaction. SKIP LOCKED lets several relays run at once without taking the same rows;
 * if the caller rolls back (Redis failed), the rows wait for the next round. Topics no process
 * here knows (a newer release wrote them) are left for a relay that does.
 */
export async function claimPending(
  db: EntityManager,
  topics: readonly string[],
  limit: number,
): Promise<OutboxMessageData[]> {
  const rows = await rowsOf<OutboxMessageData>(
    db,
    `WITH batch AS (
       SELECT id FROM outbox
        WHERE published_at IS NULL AND topic = ANY($1::text[])
        ORDER BY id
        LIMIT $2
        FOR UPDATE SKIP LOCKED
     )
     UPDATE outbox o SET published_at = now()
       FROM batch WHERE o.id = batch.id
     RETURNING o.id::text AS id, o.tenant_id AS "tenantId", o.topic, o.payload`,
    [topics, limit],
  );
  // RETURNING keeps no order; relay in the order the rows were written
  return rows.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
}

/** Deletes up to `limit` rows relayed before `before`; returns how many went. */
export async function deleteRelayedBefore(
  db: EntityManager,
  before: Date,
  limit: number,
): Promise<number> {
  const rows = await rowsOf<{ id: string }>(
    db,
    `DELETE FROM outbox
      WHERE id IN (
        SELECT id FROM outbox
         WHERE published_at < $1
         ORDER BY id
         LIMIT $2
      )
      RETURNING id`,
    [before, limit],
  );
  return rows.length;
}

/**
 * One payload field of the rows of a topic not relayed yet, for a sweep that must not take work
 * still on its way to its queue for work that was lost (the stalled-import sweep).
 */
export async function pendingPayloadValues(
  db: EntityManager,
  topic: string,
  field: string,
): Promise<Set<string>> {
  const rows = await rowsOf<{ value: string | null }>(
    db,
    `SELECT DISTINCT payload ->> $2 AS value FROM outbox
      WHERE published_at IS NULL AND topic = $1`,
    [topic, field],
  );
  return new Set(rows.flatMap((row) => (row.value ? [row.value] : [])));
}
