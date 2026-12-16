import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Decided 16/12/2026 (owner): a team notice keeps the leads or clients it is about (`data.ids`) and
 * opens their list instead of a report. Notices sent before learn theirs from what the agent did
 * that Vietnam day: leads and clients they created, contacts they logged, stages and drops they
 * set, policies they added (the holder). Their link moves to the list.
 */
export class TeamNoticeRecords1767888000000 implements MigrationInterface {
  name = 'TeamNoticeRecords1767888000000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TEMP TABLE team_notice_records ON COMMIT DROP AS
      WITH src AS (
        SELECT 'LEAD_NEW' AS kind, l.tenant_id, l.created_by AS by, l.created_at AS at, l.id, '' AS stage
          FROM leads l WHERE l.created_by IS NOT NULL
        UNION ALL
        SELECT 'CONTACT', i.tenant_id, i.created_by, i.created_at, i.lead_id, ''
          FROM interactions i WHERE i.lead_id IS NOT NULL AND i.created_by IS NOT NULL
        UNION ALL
        SELECT 'LEAD_STAGE', h.tenant_id, h.changed_by, h.changed_at, h.lead_id, coalesce(h.new_value, '')
          FROM lead_history h WHERE h.field = 'stage' AND h.changed_by IS NOT NULL
        UNION ALL
        SELECT 'LEAD_DROPPED', h.tenant_id, h.changed_by, h.changed_at, h.lead_id, ''
          FROM lead_history h
         WHERE h.field IN ('careStatus', 'interest') AND h.new_value IN ('DROPPED', 'NOT_INTERESTED')
           AND h.changed_by IS NOT NULL
        UNION ALL
        SELECT 'CLIENT_NEW', c.tenant_id, c.created_by, c.created_at, c.id, ''
          FROM clients c WHERE c.created_by IS NOT NULL
        UNION ALL
        SELECT 'POLICY_NEW', p.tenant_id, p.created_by, p.created_at, p.holder_client_id, ''
          FROM policies p WHERE p.created_by IS NOT NULL AND p.holder_client_id IS NOT NULL
      ), latest AS (
        SELECT DISTINCT ON (kind, tenant_id, by, day, stage, id) kind, tenant_id, by, day, stage, id, at
          FROM (SELECT src.*, (src.at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text AS day FROM src) dated
         ORDER BY kind, tenant_id, by, day, stage, id, at DESC
      )
      SELECT kind, tenant_id, by::text AS by, day, stage,
             (array_agg(id::text ORDER BY at DESC))[1:100] AS ids
        FROM latest GROUP BY kind, tenant_id, by, day, stage
    `);
    await db.query(`
      UPDATE notifications n
         SET data = n.data || jsonb_build_object('ids', to_jsonb(r.ids))
        FROM team_notice_records r
       WHERE n.type IN ('TEAM_LEAD', 'TEAM_CONTACT', 'TEAM_CLIENT') AND NOT n.data ? 'ids'
         AND r.tenant_id = n.tenant_id AND r.kind = n.data->>'kind' AND r.by = n.data->>'userId'
         AND r.day = n.data->>'day' AND r.stage = coalesce(n.data->>'stage', '')
    `);
    // Nothing found (the records are gone): the notice opens an empty list rather than a report
    await db.query(`
      UPDATE notifications
         SET data = CASE WHEN data ? 'ids' THEN data ELSE data || '{"ids": []}'::jsonb END,
             link = CASE WHEN type = 'TEAM_CLIENT' THEN '/clients?scope=all' ELSE '/leads?tab=all' END
       WHERE type IN ('TEAM_LEAD', 'TEAM_CONTACT', 'TEAM_CLIENT')
    `);
    // The other notices that opened a page too general to act on
    await db.query(`
      UPDATE notifications SET link = '/leads?tab=overdue' WHERE type = 'TEAM_OVERDUE';
      UPDATE notifications SET link = '/tasks?due=overdue' WHERE type = 'TASKS_OVERDUE';
      UPDATE notifications
         SET link = CASE WHEN coalesce((data->>'premiumDue')::int, 0) > 0
                         THEN '/clients?signal=due' ELSE '/clients?signal=birthday' END
       WHERE type = 'CLIENT_SIGNALS'
    `);
  }

  async down(): Promise<void> {
    // The old links led to reports that no longer say anything the list does not
  }
}
