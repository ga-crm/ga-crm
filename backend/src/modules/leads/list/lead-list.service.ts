import { Injectable } from '@nestjs/common';
import type { EntityManager, SelectQueryBuilder } from 'typeorm';
import { forbidden } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AccessService } from '../../access/access.api.js';
import { AgentsService } from '../../agents/agents.api.js';
import { noticeRecords } from '../../notifications/notifications.api.js';
import { MAX_ASSIGN } from '../assignment/lead-assignment.dto.js';
import { LeadAccess } from '../shared/lead.access.js';
import type { Lead } from '../shared/lead.entities.js';
import {
  hasNewComment,
  isCareDue,
  isOverdue,
  isUnlogged,
  LEAD_STAGES,
} from '../shared/lead.rules.js';
import { careCadences } from '../shared/lead-care-due.queries.js';
import { isNextMissed } from '../care/lead-next-missed.rules.js';
import { LeadDeadlineService } from '../shared/lead-deadline.service.js';
import type { ListLeadsQueryDto } from './lead-list.dto.js';
import type { LatestNote } from './lead-latest-note.queries.js';
import { latestNotes } from './lead-latest-note.queries.js';
import {
  countLeads,
  filterLeads,
  firstLeads,
  leadIds,
  leadPage,
  leadsInStage,
  orderLeads,
} from './lead-list.queries.js';
import { CampaignStoreService } from '../shared/campaign-store.service.js';

/** Section 16 kanban: cards per column; the count says how many more there are. */
const BOARD_CARDS = 50;

/** Section 17.7: the lead list, the kanban board and "select all" (LEAD-24, LEAD-35 to LEAD-38). */
@Injectable()
export class LeadListService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly access: AccessService,
    private readonly agents: AgentsService,
    private readonly deadlines: LeadDeadlineService,
    private readonly campaignStore: CampaignStoreService,
  ) {}

  /** LEAD-35 + LEAD-38: the filter and the order shared by the list, the board and "select all". */
  private async listPlan(
    actor: Actor,
    query: ListLeadsQueryDto,
    db: EntityManager,
    options: { allStages?: boolean; reachOnly?: boolean } = {},
  ) {
    const scope = this.leadAccess.scopeOf(actor);
    // Decided 17/12/2026 (owner): "Lead chưa phân công" is for who gives leads out
    if (query.pool && !this.leadAccess.manages(actor)) throw forbidden();
    const now = new Date();
    const deadline = (await this.deadlines.deadline(scope, db)).ms;
    const line = await this.leadAccess.lineOf(actor, db);
    // Decided 16/12/2026 (owner): a notice opens the list of its leads; someone else's lists none
    const noticeIds = query.notice
      ? ((await noticeRecords(db, scope.tenantId, actor.id, query.notice)) ??
        [])
      : undefined;
    const filtered = async () =>
      filterLeads(
        await this.leadAccess.visibleLeads(actor, db, {
          reachOnly: options.reachOnly,
        }),
        actor,
        query,
        now,
        deadline,
        { allStages: options.allStages, line, noticeIds },
      );
    const ordered = (builder: SelectQueryBuilder<Lead>) =>
      orderLeads(builder, query, now, deadline);
    return { scope, filtered, ordered, now, deadline };
  }

  /**
   * LEAD-24: "Chọn tất cả theo bộ lọc". The ids of the leads the current filter shows, in list order,
   * up to the 200 one assignment takes. Lead managers only, since only they assign.
   */
  async selectIds(actor: Actor, query: ListLeadsQueryDto) {
    // LEAD-24 for whoever assigns; the list itself is already limited to what they see (LEAD-6)
    if (
      !this.leadAccess.manages(actor) &&
      !this.leadAccess.assignsInLine(actor)
    )
      throw forbidden();
    return this.tenantDb.run(this.leadAccess.scopeOf(actor), async (db) => {
      const { filtered, ordered } = await this.listPlan(actor, query, db, {
        reachOnly: true,
      });
      const ids = await leadIds(ordered(await filtered()), MAX_ASSIGN);
      const total = await countLeads(await filtered());
      return { ids, total };
    });
  }

  /**
   * Section 16 "kanban" + LEAD-19: the leads of the current filter by stage, each column in list
   * order (LEAD-38) with its total and up to 50 cards. `canWork` says which cards may move.
   */
  async board(actor: Actor, query: ListLeadsQueryDto) {
    return this.tenantDb.run(this.leadAccess.scopeOf(actor), async (db) => {
      const { scope, filtered, ordered, now, deadline } = await this.listPlan(
        actor,
        query,
        db,
        { allStages: true },
      );
      const columns = [];
      for (const stage of LEAD_STAGES) {
        const inStage = async () => leadsInStage(await filtered(), stage);
        const items = await firstLeads(ordered(await inStage()), BOARD_CARDS);
        const total = await countLeads(await inStage());
        columns.push({ stage, total, items });
      }
      const rows = await this.rows(
        actor,
        scope,
        columns.flatMap((column) => column.items),
        now,
        deadline,
        db,
      );
      const byId = new Map(rows.map((row) => [row.id, row]));
      const line = await this.leadAccess.lineOf(actor, db);
      return {
        columns: columns.map((column) => ({
          stage: column.stage,
          total: column.total,
          items: column.items.map((lead) => ({
            ...byId.get(lead.id)!,
            canWork: this.leadAccess.canWork(actor, lead, line),
          })),
        })),
      };
    });
  }

  async list(actor: Actor, query: ListLeadsQueryDto) {
    return this.tenantDb.run(this.leadAccess.scopeOf(actor), async (db) => {
      const { scope, filtered, ordered, now, deadline } = await this.listPlan(
        actor,
        query,
        db,
      );
      const items = await leadPage(
        ordered(await filtered()),
        query.page,
        query.pageSize,
      );
      const total = await countLeads(await filtered());
      return {
        items: await this.rows(actor, scope, items, now, deadline, db),
        page: query.page,
        pageSize: query.pageSize,
        total,
      };
    });
  }

  /** LEAD-37: one row of the list (or card of the board). */
  private async rows(
    actor: Actor,
    scope: Scope,
    items: Lead[],
    now: Date,
    deadline: number,
    db: EntityManager,
  ) {
    const agentNames = await this.agents.namesByCode(
      scope,
      // Decided 17/12/2026: who held a pooled lead last is named in "Lead chưa phân công"
      items
        .flatMap((lead) => [lead.assignedAgentCode, lead.releasedFrom])
        .filter((code): code is string => !!code),
      db,
    );
    const campaigns = await this.campaignStore.get().campaignNames(
      db,
      scope,
      items.flatMap((lead) => lead.campaignId ?? []),
    );
    // Decided 26/11/2026: leads the viewer sees only because they support them
    const codes = await this.access.leadAgentCodes(actor, db);
    const supported =
      codes === null
        ? new Set<string>()
        : await this.leadAccess.supportedBy(
            actor.id,
            items
              .filter(
                (lead) =>
                  !lead.assignedAgentCode ||
                  !codes.includes(lead.assignedAgentCode),
              )
              .map((lead) => lead.id),
            db,
          );
    const line = await this.leadAccess.lineOf(actor, db);
    const cadences = await careCadences(db, scope.tenantId);
    // Decided 17/12/2026 (owner): the latest note, only where the viewer reads the lead's notes
    const notes = new Map(
      (
        await latestNotes(
          db,
          scope.tenantId,
          items
            .filter((lead) =>
              this.leadAccess.seesNotes(
                actor,
                lead,
                line,
                supported.has(lead.id),
              ),
            )
            .map((lead) => lead.id),
        )
      ).map((note) => [note.leadId, note]),
    );
    return items.map((lead) => ({
      id: lead.id,
      fullName: lead.fullName,
      // PDP-3: masked for whoever cannot work on the lead, a supporter included; since 15/12/2026
      // shown to the line manager of its agent
      phone: this.leadAccess.phoneFor(actor, lead, line),
      supporting: supported.has(lead.id),
      source: lead.source,
      phoneSource: lead.phoneSource,
      // Decided 03/12/2026: the list follows the GA's lead file, which also has these three
      province: lead.province,
      description: lead.description,
      latestNote: latestNoteOf(notes.get(lead.id)),
      updatedAt: lead.updatedAt,
      leadDate: lead.leadDate,
      stage: lead.stage,
      interest: lead.interest,
      careStatus: lead.careStatus,
      assignedAgentCode: lead.assignedAgentCode,
      releaseReason: lead.releaseReason,
      releasedAt: lead.releasedAt,
      releasedFrom: lead.releasedFrom,
      releasedFromName: lead.releasedFrom
        ? (agentNames.get(lead.releasedFrom) ?? null)
        : null,
      agentName: lead.assignedAgentCode
        ? (agentNames.get(lead.assignedAgentCode) ?? null)
        : null,
      campaignId: lead.campaignId,
      campaignName: lead.campaignId
        ? (campaigns.get(lead.campaignId) ?? null)
        : null,
      assignedAt: lead.assignedAt,
      firstContactAt: lead.firstContactAt,
      lastContactAt: lead.lastContactAt,
      nextActionAt: lead.nextActionAt,
      consentMarketing: lead.consentMarketing,
      origin: lead.origin,
      ...flagsOf(actor, lead, now.getTime(), deadline, cadences),
    }));
  }
}

/** The flags of a row: new to its agent, a new comment, overdue (LEAD-29), unlogged, care due, a promise missed. */
const flagsOf = (
  actor: Actor,
  lead: Lead,
  now: number,
  deadline: number,
  cadences: ReadonlyMap<string, number>,
) => ({
  isNew: !!lead.assignedAgentCode && !lead.assigneeViewedAt,
  newComment: hasNewComment(actor, lead),
  overdue: isOverdue(lead, now, deadline),
  unlogged: isUnlogged(lead),
  // Decided 22/12/2026 (owner): past the care cadence of its care result
  careDue: isCareDue(lead, cadences, now),
  // Decided 22/12/2026 (owner): past its promised day with no care logged since
  nextMissed: isNextMissed(lead, now),
});

const latestNoteOf = (note: LatestNote | undefined) =>
  note
    ? {
        type: note.type,
        outcome: note.outcome,
        result: note.result,
        note: note.note,
        occurredAt: note.occurredAt,
      }
    : null;
