import type { SelectQueryBuilder } from 'typeorm';
import type { Lead } from '../shared/lead.entities.js';
import type { TrackingMetric } from './lead-pool.constants.js';
import type { TrackingPeriods, TrackingTally } from './lead-tracking.types.js';

/** The leads still not contacted after this long, in the template's "Chưa liên hệ sau 12 giờ". */
export const LATE_CONTACT_MS = 12 * 3_600_000;

/** As LEAD-29 counts a contact: a first contact, an interest or a care status written. */
const LATE_CONTACT = `lead.firstContactAt IS NULL AND lead.interest IS NULL
  AND lead.careStatus IS NULL AND COALESCE(lead.assignedAt, lead.createdAt) < :lateAfter`;

/**
 * The template's "Đang chăm sóc - Tiềm năng cao": being cared for, with an interest the GA marks as
 * an opportunity (as the "Tiềm năng" count of the lead list's per-agent tab). Confirmed 13/12/2026.
 */
const CARING_POTENTIAL = `lead.careStatus = 'CARING' AND lead.interest IN (
  SELECT opt.code FROM lead_options opt
  WHERE opt.kind = 'interest' AND opt.is_opportunity)`;

/** A source the sheet has no column for: not an active value of the GA's catalogue. */
const OTHER_SOURCE = `NOT EXISTS (
  SELECT 1 FROM lead_options src
   WHERE src.tenant_id = lead.tenantId AND src.kind = 'source' AND src.code = lead.source
     AND src.active AND src.merged_into IS NULL)`;

/**
 * Decided 17/12/2026 (owner): the leads behind one count of the sheet, as `trackingByAgent` counts
 * them; "new" counts back from `periods` (the range's last day).
 */
export function trackingLeads(
  builder: SelectQueryBuilder<Lead>,
  metric: TrackingMetric,
  now: Date,
  periods: TrackingPeriods,
): SelectQueryBuilder<Lead> {
  switch (metric) {
    case 'newToday':
      return builder.andWhere('lead.leadDate >= :metricSince', {
        metricSince: periods.today,
      });
    case 'newThisWeek':
      return builder.andWhere('lead.leadDate >= :metricSince', {
        metricSince: periods.weekStart,
      });
    case 'newThisMonth':
      return builder.andWhere('lead.leadDate >= :metricSince', {
        metricSince: periods.monthStart,
      });
    case 'contacted':
      return builder.andWhere('lead.firstContactAt IS NOT NULL');
    case 'lateContact':
      return builder.andWhere(LATE_CONTACT, {
        lateAfter: new Date(now.getTime() - LATE_CONTACT_MS),
      });
    case 'caringPotential':
      return builder.andWhere(CARING_POTENTIAL);
    case 'otherSource':
      return builder.andWhere(OTHER_SOURCE);
  }
}

/** One count per agent and value of a lead field: interest, care status or source. */
async function byField(
  builder: SelectQueryBuilder<Lead>,
  field: 'interest' | 'careStatus' | 'source',
): Promise<{ code: string | null; value: string; n: number }[]> {
  const rows = await builder
    .clone()
    .select('lead.assignedAgentCode', 'code')
    .addSelect(`lead.${field}`, 'value')
    .addSelect('COUNT(*)', 'n')
    .andWhere(`lead.${field} IS NOT NULL`)
    .groupBy('lead.assignedAgentCode')
    .addGroupBy(`lead.${field}`)
    .getRawMany<{ code: string | null; value: string; n: string }>();
  return rows.map((row) => ({ ...row, n: Number(row.n) }));
}

/**
 * Decided 13/12/2026 (owner): the "Theo dõi lead theo nhân viên" sheet, per agent: received today,
 * this week (15/12/2026) and this month (LEAD-5 lead date), contacted, still not contacted 12 hours after it was given (or came in,
 * for a lead nobody holds), and the leads by interest, care status and source. Counts only.
 */
export async function trackingByAgent(
  builder: SelectQueryBuilder<Lead>,
  now: Date,
  periods: TrackingPeriods,
): Promise<TrackingTally[]> {
  const base = await builder
    .clone()
    .select('lead.assignedAgentCode', 'code')
    .addSelect('COUNT(*)', 'total')
    .addSelect('COUNT(*) FILTER (WHERE lead.leadDate >= :today)', 'newToday')
    .addSelect(
      'COUNT(*) FILTER (WHERE lead.leadDate >= :weekStart)',
      'newThisWeek',
    )
    .addSelect(
      'COUNT(*) FILTER (WHERE lead.leadDate >= :monthStart)',
      'newThisMonth',
    )
    .addSelect(
      'COUNT(*) FILTER (WHERE lead.firstContactAt IS NOT NULL)',
      'contacted',
    )
    .addSelect(`COUNT(*) FILTER (WHERE ${LATE_CONTACT})`, 'lateContact')
    .addSelect(`COUNT(*) FILTER (WHERE ${CARING_POTENTIAL})`, 'caringPotential')
    .setParameter('today', periods.today)
    .setParameter('weekStart', periods.weekStart)
    .setParameter('monthStart', periods.monthStart)
    .setParameter('lateAfter', new Date(now.getTime() - LATE_CONTACT_MS))
    .groupBy('lead.assignedAgentCode')
    .getRawMany<Record<string, string | null>>();
  const tallies = new Map<string | null, TrackingTally>(
    base.map((row) => [
      row.code,
      {
        code: row.code,
        total: Number(row.total),
        newToday: Number(row.newToday),
        newThisWeek: Number(row.newThisWeek),
        newThisMonth: Number(row.newThisMonth),
        contacted: Number(row.contacted),
        lateContact: Number(row.lateContact),
        caringPotential: Number(row.caringPotential),
        interests: new Map(),
        careStatuses: new Map(),
        sources: new Map(),
      },
    ]),
  );
  const fields = [
    ['interest', 'interests'],
    ['careStatus', 'careStatuses'],
    ['source', 'sources'],
  ] as const;
  for (const [field, into] of fields)
    for (const row of await byField(builder, field))
      tallies.get(row.code)?.[into].set(row.value, row.n);
  return [...tallies.values()];
}
