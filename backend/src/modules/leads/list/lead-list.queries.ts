import type { SelectQueryBuilder } from 'typeorm';
import { escapeLike } from '../../../common/pagination.js';
import { normalizeName } from '../../../common/normalize.js';
import type { Actor } from '../../../common/rbac.js';
import {
  departedCodesSql,
  seesEveryContact,
} from '../../access/access.api.js';
import { STOPPED_AGENT_STATUS } from '../../agents/agents.api.js';
import type { Lead } from '../shared/lead.entities.js';
import { SUPPORTED_BY_VIEWER } from '../shared/lead.queries.js';
import { careDueLeads } from '../shared/lead-care-due.queries.js';
import { UNLOGGED_STAGES } from '../shared/lead.rules.js';
import type { ListLeadsQueryDto } from './lead-list.dto.js';
import { heldLeads, poolLeads } from './lead-pool.queries.js';
import { trackingLeads } from './lead-tracking.queries.js';
import { trackingPeriods } from './lead-tracking.rules.js';
import { todayInVietnam } from '../../../common/validators.js';

const FAR_FUTURE = '2999-01-01T00:00:00Z';

/** LEAD-35: the filters of the list, the board and "select all", on the leads a person sees. */
export function filterLeads(
  builder: SelectQueryBuilder<Lead>,
  actor: Actor,
  query: ListLeadsQueryDto,
  now: Date,
  deadline: number,
  options: {
    allStages?: boolean;
    line?: readonly string[];
    /** Decided 16/12/2026: the leads a notice names (`notice`), none when it names none. */
    noticeIds?: readonly string[];
  } = {},
): SelectQueryBuilder<Lead> {
  if (query.q) {
    const name = `%${escapeLike(normalizeName(query.q))}%`;
    const digits = query.q.replace(/\D/g, '');
    // PDP-3: searching by phone would let others confirm a number they only see masked, so a
    // number finds only the leads whose phone the person sees: their own (03/12/2026), any lead
    // for the GA director (09/12/2026), their line's for a line manager (15/12/2026)
    if (digits.length >= 3 && seesEveryContact(actor))
      builder.andWhere('(lead.nameNorm LIKE :name OR lead.phone LIKE :digits)', {
        name,
        digits: `%${digits}%`,
      });
    else if (digits.length >= 3 && actor.agentCode)
      builder.andWhere(
        '(lead.nameNorm LIKE :name OR (lead.phone LIKE :digits AND lead.assignedAgentCode IN (:...ownCodes)))',
        {
          name,
          digits: `%${digits}%`,
          ownCodes: options.line?.length ? options.line : [actor.agentCode],
        },
      );
    else builder.andWhere('lead.nameNorm LIKE :name', { name });
  }
  if (query.interest)
    builder.andWhere(
      query.interest === 'NONE'
        ? 'lead.interest IS NULL'
        : 'lead.interest = :interest',
      { interest: query.interest },
    );
  if (query.care)
    builder.andWhere(
      query.care === 'NONE'
        ? 'lead.careStatus IS NULL'
        : 'lead.careStatus = :care',
      { care: query.care },
    );
  if (query.stage && !options.allStages)
    builder.andWhere('lead.stage = :stage', { stage: query.stage });
  if (query.source)
    builder.andWhere('lead.source = :source', { source: query.source });
  if (query.phoneSource)
    builder.andWhere('lead.phoneSource = :phoneSource', {
      phoneSource: query.phoneSource,
    });
  if (query.product)
    builder.andWhere('lead.productCode = :product', {
      product: query.product,
    });
  if (query.province)
    builder.andWhere('lead.provinceCode = :province', {
      province: query.province,
    });
  if (query.ward)
    builder.andWhere('lead.wardCode = :ward', { ward: query.ward });
  if (query.campaignId)
    builder.andWhere('lead.campaignId = :campaignId', {
      campaignId: query.campaignId,
    });
  if (query.assignee === 'DEPARTED')
    // Open question 12e: leads still held by people who have left
    builder.andWhere(
      `lead.assignedAgentCode IN ${departedCodesSql(':tenantId', ':stoppedStatus')}`,
      { stoppedStatus: STOPPED_AGENT_STATUS },
    );
  else if (query.assignee)
    builder.andWhere(
      query.assignee === 'NONE'
        ? 'lead.assignedAgentCode IS NULL'
        : 'lead.assignedAgentCode = :assignee',
      { assignee: query.assignee },
    );
  if (query.from)
    builder.andWhere('lead.leadDate >= :from', { from: query.from });
  if (query.to) builder.andWhere('lead.leadDate <= :to', { to: query.to });
  viewLeads(builder, actor, query, now, deadline);
  if (options.noticeIds) noticeLeads(builder, options.noticeIds);
  return builder;
}

/** The list's tabs and views: the pool, the leads someone holds, a count of "Báo cáo lead". */
function viewLeads(
  builder: SelectQueryBuilder<Lead>,
  actor: Actor,
  query: ListLeadsQueryDto,
  now: Date,
  deadline: number,
): void {
  // Decided 27/11/2026: the pool of leads their agent dropped or left without care
  if (query.released) releasedLeads(builder);
  if (query.pool) poolLeads(builder, query.pool);
  if (query.held) heldLeads(builder);
  // Decided 17/12/2026 (owner): a count of "Báo cáo lead", counted back from the range's last day
  if (query.metric)
    trackingLeads(
      builder,
      query.metric,
      now,
      trackingPeriods(query.to ?? todayInVietnam()),
    );
  if (query.overdue) overdueLeads(builder, now, deadline);
  if (query.unlogged) unloggedLeads(builder);
  if (query.careDue) careDueLeads(builder, now);
  if (query.isNew) newlyAssignedLeads(builder, actor);
  if (query.newComment) newCommentLeads(builder, actor);
  if (query.mine) assignedTo(builder, actor);
  // Decided 29/11/2026: the leads the viewer supports, in a tab of their own
  if (query.supporting) supportedLeads(builder, actor);
}

/** LEAD-38: the order of the list, unless the person sorts by lead date. */
export function orderLeads(
  builder: SelectQueryBuilder<Lead>,
  query: ListLeadsQueryDto,
  now: Date,
  deadline: number,
): SelectQueryBuilder<Lead> {
  if (query.order) {
    const direction = query.order === 'asc' ? 'ASC' : 'DESC';
    return builder
      .orderBy('lead.leadDate', direction)
      .addOrderBy('lead.id', direction);
  }
  // LEAD-38: overdue first, then the next thing due, then the most recently assigned
  return builder
    .orderBy(
      `CASE WHEN lead.assignedAgentCode IS NOT NULL AND lead.assignedAt < :overdueAfter
             AND lead.firstContactAt IS NULL AND lead.interest IS NULL AND lead.careStatus IS NULL
             THEN 1 ELSE 0 END`,
      'DESC',
    )
    .addOrderBy(
      `COALESCE(lead.nextActionAt, '${FAR_FUTURE}'::timestamptz)`,
      'ASC',
    )
    .addOrderBy('lead.assignedAt', 'DESC', 'NULLS LAST')
    .addOrderBy('lead.id', 'DESC')
    .setParameter('overdueAfter', new Date(now.getTime() - deadline));
}

/** LEAD-29 */
export function overdueLeads(
  builder: SelectQueryBuilder<Lead>,
  now: Date,
  deadline: number,
): SelectQueryBuilder<Lead> {
  return builder.andWhere(
    `lead.assignedAgentCode IS NOT NULL AND lead.assignedAt < :overdueAfter
        AND lead.firstContactAt IS NULL AND lead.interest IS NULL AND lead.careStatus IS NULL`,
    { overdueAfter: new Date(now.getTime() - deadline) },
  );
}

/** Decided 20/12/2026 (owner): past "Mới" with no contact logged (`isUnlogged`). */
export function unloggedLeads(
  builder: SelectQueryBuilder<Lead>,
): SelectQueryBuilder<Lead> {
  return builder.andWhere(
    `lead.assignedAgentCode IS NOT NULL AND lead.lastContactAt IS NULL
        AND lead.stage NOT IN (:...unloggedStages)`,
    { unloggedStages: [...UNLOGGED_STAGES] },
  );
}

/** CMT-3 */
export function newCommentLeads(
  builder: SelectQueryBuilder<Lead>,
  actor: Actor,
): SelectQueryBuilder<Lead> {
  return builder.andWhere(
    `lead.assignedAgentCode = :ownCode AND lead.lastCommentAt IS NOT NULL
        AND lead.lastCommentBy IS DISTINCT FROM :me
        AND (lead.assigneeViewedAt IS NULL OR lead.lastCommentAt > lead.assigneeViewedAt)`,
    { ownCode: actor.agentCode ?? '-', me: actor.id },
  );
}

export function newlyAssignedLeads(
  builder: SelectQueryBuilder<Lead>,
  actor: Actor,
): SelectQueryBuilder<Lead> {
  return builder.andWhere(
    actor.agentCode
      ? 'lead.assignedAgentCode = :ownCode AND lead.assigneeSeenAt IS NULL'
      : 'lead.assignedAgentCode IS NOT NULL AND lead.assigneeSeenAt IS NULL',
    { ownCode: actor.agentCode },
  );
}

/** The person's own leads. */
export function assignedTo(
  builder: SelectQueryBuilder<Lead>,
  actor: Actor,
): SelectQueryBuilder<Lead> {
  return builder.andWhere('lead.assignedAgentCode = :mine', {
    mine: actor.agentCode ?? '-',
  });
}

export function unassignedLeads(
  builder: SelectQueryBuilder<Lead>,
): SelectQueryBuilder<Lead> {
  return builder.andWhere('lead.assignedAgentCode IS NULL');
}

/** Decided 26/11/2026: the leads the person supports. */
export function supportedLeads(
  builder: SelectQueryBuilder<Lead>,
  actor: Actor,
): SelectQueryBuilder<Lead> {
  return builder.andWhere(SUPPORTED_BY_VIEWER, { supporterId: actor.id });
}

/** Decided 27/11/2026: the pool of leads their agent dropped or left without care. */
export function releasedLeads(
  builder: SelectQueryBuilder<Lead>,
): SelectQueryBuilder<Lead> {
  return builder.andWhere(
    'lead.releasedAt IS NOT NULL AND lead.assignedAgentCode IS NULL',
  );
}

/** Section 16 kanban: one column. */
export function leadsInStage(
  builder: SelectQueryBuilder<Lead>,
  stage: string,
): SelectQueryBuilder<Lead> {
  return builder.andWhere('lead.stage = :column', { column: stage });
}

export function firstLeads(
  builder: SelectQueryBuilder<Lead>,
  limit: number,
): Promise<Lead[]> {
  return builder.limit(limit).getMany();
}

export function leadPage(
  builder: SelectQueryBuilder<Lead>,
  page: number,
  pageSize: number,
): Promise<Lead[]> {
  return builder
    .offset((page - 1) * pageSize)
    .limit(pageSize)
    .getMany();
}

/** LEAD-24: the ids, in the builder's order. */
export async function leadIds(
  builder: SelectQueryBuilder<Lead>,
  limit: number,
): Promise<string[]> {
  const rows = await builder.select('lead.id').limit(limit).getMany();
  return rows.map((row) => row.id);
}

export function countLeads(builder: SelectQueryBuilder<Lead>): Promise<number> {
  return builder.getCount();
}

/** The values a column takes among these leads, for the filters. */
export async function distinctValues(
  builder: SelectQueryBuilder<Lead>,
  column: string,
): Promise<string[]> {
  return (
    await builder
      .select(`DISTINCT lead.${column}`, 'value')
      .andWhere(`lead.${column} IS NOT NULL`)
      .getRawMany<{ value: string }>()
  ).map((row) => row.value);
}

/** Decided 09/12/2026 (owner): one agent's leads in one stage, for the overview by agent. */
export interface AgentStageTally {
  code: string | null;
  stage: string;
  total: number;
  overdue: number;
  unseen: number;
  newThisMonth: number;
  potential: number;
  contacted: number;
  reported: number;
}

/**
 * Decided 09/12/2026 (owner): the leads of the query counted by agent (null for unassigned) and
 * stage, with how many are overdue (LEAD-29) and how many their agent has not opened yet.
 */
export async function tallyByAgent(
  builder: SelectQueryBuilder<Lead>,
  now: Date,
  deadline: number,
  monthStart: string,
): Promise<AgentStageTally[]> {
  const rows = await builder
    .select('lead.assignedAgentCode', 'code')
    .addSelect('lead.stage', 'stage')
    .addSelect('COUNT(*)', 'total')
    .addSelect(
      `COUNT(*) FILTER (WHERE lead.assignedAgentCode IS NOT NULL AND lead.assignedAt < :overdueAfter
        AND lead.firstContactAt IS NULL AND lead.interest IS NULL AND lead.careStatus IS NULL)`,
      'overdue',
    )
    .addSelect(
      'COUNT(*) FILTER (WHERE lead.assignedAgentCode IS NOT NULL AND lead.assigneeSeenAt IS NULL)',
      'unseen',
    )
    // Decided 10/12/2026 (owner): received this month, open and interested, contacted, reported
    .addSelect('COUNT(*) FILTER (WHERE lead.leadDate >= :monthStart)', 'newThisMonth')
    .addSelect(
      `COUNT(*) FILTER (WHERE lead.stage NOT IN ('ISSUED', 'LOST') AND lead.interest IN (
        SELECT opt.code FROM lead_options opt
        WHERE opt.kind = 'interest' AND opt.is_opportunity))`,
      'potential',
    )
    .addSelect('COUNT(*) FILTER (WHERE lead.firstContactAt IS NOT NULL)', 'contacted')
    .addSelect(
      `COUNT(*) FILTER (WHERE lead.interest IS NOT NULL OR lead.careStatus IS NOT NULL
        OR NULLIF(BTRIM(lead.description), '') IS NOT NULL)`,
      'reported',
    )
    .setParameter('overdueAfter', new Date(now.getTime() - deadline))
    .setParameter('monthStart', monthStart)
    .groupBy('lead.assignedAgentCode')
    .addGroupBy('lead.stage')
    .getRawMany<{
      code: string | null;
      stage: string;
      total: string;
      overdue: string;
      unseen: string;
      newThisMonth: string;
      potential: string;
      contacted: string;
      reported: string;
    }>();
  return rows.map((row) => ({
    code: row.code,
    stage: row.stage,
    total: Number(row.total),
    overdue: Number(row.overdue),
    unseen: Number(row.unseen),
    newThisMonth: Number(row.newThisMonth),
    potential: Number(row.potential),
    contacted: Number(row.contacted),
    reported: Number(row.reported),
  }));
}

/** Decided 16/12/2026 (owner): the leads a notice names (`notice`); none when it names none. */
function noticeLeads(
  builder: SelectQueryBuilder<Lead>,
  ids: readonly string[],
): void {
  builder.andWhere(ids.length > 0 ? 'lead.id IN (:...noticeIds)' : '1 = 0', {
    noticeIds: ids,
  });
}

/** A lead's latest entry of its notes and contacts, for the list (decided 17/12/2026). */
