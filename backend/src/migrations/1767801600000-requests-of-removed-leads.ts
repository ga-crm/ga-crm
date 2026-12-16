import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 16/12/2026 (owner): deleting, erasing or merging a lead now lets go of it in the pending
 * assignment requests that name it (`dropRemovedLeads`). Requests already waiting on such leads are
 * settled the same way once: the removed leads leave the request, and a request left with none is
 * cancelled. Nobody decided those, so `decided_by` stays empty; the lead's deletion time is the
 * decision time.
 */
export class RequestsOfRemovedLeads1767801600000 implements MigrationInterface {
  name = 'RequestsOfRemovedLeads1767801600000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      WITH hit AS (
        SELECT a.id,
               array(SELECT r FROM unnest(a.record_ids) r
                      WHERE EXISTS (SELECT 1 FROM leads l
                                     WHERE l.tenant_id = a.tenant_id AND l.id = r
                                       AND l.deleted_at IS NULL AND l.erased_at IS NULL)) AS rest,
               (SELECT max(coalesce(l.deleted_at, l.erased_at)) FROM leads l
                 WHERE l.tenant_id = a.tenant_id AND l.id = ANY (a.record_ids)) AS gone_at
          FROM assignment_requests a
         WHERE a.status = 'PENDING' AND a.kind <> 'CLIENT'
      )
      UPDATE assignment_requests AS a SET
        record_ids = CASE WHEN cardinality(hit.rest) = 0 THEN a.record_ids ELSE hit.rest END,
        status     = CASE WHEN cardinality(hit.rest) = 0 THEN 'CANCELLED' ELSE a.status END,
        decided_at = CASE WHEN cardinality(hit.rest) = 0 THEN coalesce(hit.gone_at, now()) ELSE a.decided_at END
        FROM hit
       WHERE a.id = hit.id AND cardinality(hit.rest) < cardinality(a.record_ids)
    `);
  }

  async down(): Promise<void> {
    // Settled requests are not unsettled: which leads they named is no longer known
  }
}
