import type { EntityManager, SelectQueryBuilder } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { Lead } from './lead.entities.js';
import { CARE_DUE_FALLBACK } from './lead.rules.js';

/**
 * Decided 22/12/2026 (owner): "cập nhật tối thiểu N ngày 1 lần". Each care result of the catalogue may
 * say how often the agent must log care ("Ghi nhận chăm sóc") for a lead that has it; a lead with no
 * care result yet goes by the hidden "Đang chăm sóc". A held lead whose last logged care (or, before
 * any, its assignment) is older than that is due (`isCareDue` in lead.rules.ts says the same).
 */

/** The cadence in days of the lead over `alias`, or NULL for none. */
export const careEverySql = (alias: string) =>
  `(SELECT o.care_every_days FROM lead_options o
     WHERE o.tenant_id = ${alias}.tenant_id AND o.kind = 'care_status'
       AND o.code = COALESCE(${alias}.care_status, '${CARE_DUE_FALLBACK}'))`;

/** The leads over `alias` due for care at `:now` (a lead without a cadence never is). */
const careDueSql = (alias: string, now: string) =>
  `${alias}.assigned_agent_code IS NOT NULL AND ${alias}.stage <> 'LOST'
     AND GREATEST(${alias}.last_contact_at, ${alias}.assigned_at)
         + make_interval(days => ${careEverySql(alias)}) < ${now}`;

/** The list's "Quá hạn cập nhật" tab and filter. */
export function careDueLeads(
  builder: SelectQueryBuilder<Lead>,
  now: Date,
): SelectQueryBuilder<Lead> {
  return builder.andWhere(careDueSql('lead', ':careDueAt'), {
    careDueAt: now,
  });
}

/** The morning reminder: the leads due for care in a GA, by the agent who holds them. */
export function careDueByAgent(
  db: EntityManager,
  tenantId: string,
  now: Date,
): Promise<{ agentCode: string; ids: string[] }[]> {
  return rowsOf<{ agentCode: string; ids: string[] }>(
    db,
    `SELECT l.assigned_agent_code AS "agentCode", array_agg(l.id ORDER BY l.id) AS ids
       FROM leads l
      WHERE l.tenant_id = $1 AND l.deleted_at IS NULL AND l.erased_at IS NULL
        AND ${careDueSql('l', '$2')}
      GROUP BY l.assigned_agent_code`,
    [tenantId, now],
  );
}

/** The cadence of each care result of a GA, in days, for the list's rows. */
export async function careCadences(
  db: EntityManager,
  tenantId: string,
): Promise<Map<string, number>> {
  const rows = await rowsOf<{ code: string; days: number }>(
    db,
    `SELECT code, care_every_days AS days FROM lead_options
      WHERE tenant_id = $1 AND kind = 'care_status' AND care_every_days IS NOT NULL`,
    [tenantId],
  );
  return new Map(rows.map((row) => [row.code, row.days]));
}
