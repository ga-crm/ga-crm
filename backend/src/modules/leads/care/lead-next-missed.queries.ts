import type { EntityManager, SelectQueryBuilder } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { Lead } from '../shared/lead.entities.js';
import { NO_NEXT_CARE, NO_NEXT_STAGES } from './lead-next-missed.rules.js';

const day = (at: string) => `(${at} AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
const listed = (codes: readonly string[]) =>
  codes.map((code) => `'${code}'`).join(', ');

/**
 * Decided 22/12/2026 (owner): the leads over `alias` past their promised day at `now` with no care
 * logged since; `isNextMissed` in lead-next-missed.rules.ts says the same and why.
 */
export const nextMissedSql = (alias: string, now: string) =>
  `${alias}.assigned_agent_code IS NOT NULL
     AND ${alias}.stage NOT IN (${listed(NO_NEXT_STAGES)})
     AND COALESCE(${alias}.care_status, '') NOT IN (${listed(NO_NEXT_CARE)})
     AND ${day(`${alias}.next_action_at`)} < ${day(`${now}::timestamptz`)}
     AND (${alias}.last_contact_at IS NULL
          OR ${day(`${alias}.last_contact_at`)} < ${day(`${alias}.next_action_at`)})
     AND (${alias}.assigned_at IS NULL
          OR ${day(`${alias}.assigned_at`)} <= ${day(`${alias}.next_action_at`)})`;

/** The list's "Quá hẹn chưa cập nhật" tab and filter. */
export function nextMissedLeads(
  builder: SelectQueryBuilder<Lead>,
  now: Date,
): SelectQueryBuilder<Lead> {
  return builder.andWhere(nextMissedSql('lead', ':nextMissedAt'), {
    nextMissedAt: now,
  });
}

/** The morning notice: a GA's leads past their promised day, by the agent who holds them. */
export function nextMissedByAgent(
  db: EntityManager,
  tenantId: string,
  now: Date,
): Promise<{ agentCode: string; ids: string[] }[]> {
  return rowsOf<{ agentCode: string; ids: string[] }>(
    db,
    `SELECT l.assigned_agent_code AS "agentCode", array_agg(l.id ORDER BY l.id) AS ids
       FROM leads l
      WHERE l.tenant_id = $1 AND l.deleted_at IS NULL AND l.erased_at IS NULL
        AND ${nextMissedSql('l', '$2')}
      GROUP BY l.assigned_agent_code`,
    [tenantId, now],
  );
}
