import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { hasClientBook } from '../../access/access.api.js';
import { AgentsService } from '../../agents/agents.api.js';
import { GeoService } from '../../geo/geo.api.js';
import { ProductsService } from '../../products/products.api.js';
import { LeadOptionsService } from '../options/lead-options.service.js';
import { LeadAccess } from '../shared/lead.access.js';
import {
  type Comment,
  CONTACT_TYPES,
  type Lead,
  type LeadHistory,
} from '../shared/lead.entities.js';
import type { LeadTask } from '../activity/lead-task.types.js';
import {
  canLinkLead,
  CONTACT_HISTORY_FIELDS,
  hasNewComment,
  isOverdue,
  maskPhone,
} from '../shared/lead.rules.js';
import { LeadDeadlineService } from '../shared/lead-deadline.service.js';
import { userNames } from '../../users/users.api.js';
import { ClientNamesService } from './client-names.service.js';
import { handoverHistory } from './lead-handover.rules.js';
import {
  leadComments,
  leadHistory,
  leadInteractions,
  markSeen,
  type NoteWithImages,
} from './lead-pipeline.queries.js';
import { TaskStoreService } from '../activity/task-store.service.js';
import { CampaignStoreService } from '../shared/campaign-store.service.js';

const NOTE_HISTORY = ['noteEdited', 'noteDeleted']; // NOTE-8: history rows holding a note's text

/** bigint columns come back as strings; the API sends numbers. */
const numberOf = (value: string | null): number | null =>
  value === null ? null : Number(value);

/** What the lead page shows of a lead's activity (NOTE-8: the notes only to who reads them). */
interface LeadActivity {
  seesNotes: boolean;
  interactions: NoteWithImages[];
  comments: Comment[];
  tasks: LeadTask[];
  history: LeadHistory[];
}

/** Section 17.7: the lead page, with what the viewer may do on it. */
@Injectable()
export class LeadDetailService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly agents: AgentsService,
    private readonly leadOptions: LeadOptionsService,
    private readonly products: ProductsService,
    private readonly geo: GeoService,
    private readonly deadlines: LeadDeadlineService,
    private readonly taskStore: TaskStoreService,
    private readonly campaignStore: CampaignStoreService,
    private readonly clientNames: ClientNamesService,
  ) {}

  /** FAM-6: whether a lead exists and this person may see it (404 otherwise). */
  async assertVisible(actor: Actor, id: string): Promise<void> {
    await this.tenantDb.run(this.leadAccess.scopeOf(actor), (db) =>
      this.leadAccess.requireVisible(actor, id, db),
    );
  }

  /**
   * Section 17.7. Opening a lead also marks it seen for its agent (LEAD-25), without moving
   * updatedAt. `markSeen: false` reads it without counting it as seen by its assignee: the AI
   * assistant reading it is not the person opening it (AI-6).
   */
  async detail(actor: Actor, id: string, options: { markSeen?: boolean } = {}) {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const lead = await this.leadAccess.requireVisible(actor, id, db);
      const newComment = hasNewComment(actor, lead);
      const wasNew = !!lead.assignedAgentCode && !lead.assigneeSeenAt;
      if (
        options.markSeen !== false &&
        actor.agentCode &&
        lead.assignedAgentCode === actor.agentCode
      )
        await markSeen(db, lead.id, scope.tenantId);

      const activity = await this.loadActivity(actor, lead, scope, db);
      // Decided 15/12/2026: a line manager works on, and sees the contact data of, their line's leads
      const line = await this.leadAccess.lineOf(actor, db);
      const canWork = this.leadAccess.canWork(actor, lead, line);
      const manages = this.leadAccess.manages(actor);
      const people = await this.loadPeople(actor, lead, scope, activity, db);
      const { agentNames, campaign, seesClients, linkedClient } = people;

      return {
        lead: await this.leadFields(actor, lead, db, line, {
          isNew: wasNew,
          newComment,
          ms: people.ms,
        }),
        assignee: lead.assignedAgentCode
          ? {
              agentCode: lead.assignedAgentCode,
              name: agentNames.get(lead.assignedAgentCode) ?? null,
            }
          : null,
        campaign:
          lead.campaignId && campaign !== undefined
            ? { id: lead.campaignId, name: campaign }
            : null,
        ...this.activityView(actor, lead, activity, seesClients, line),
        userNames: Object.fromEntries(
          people.users.map((user) => [user.id, user.name]),
        ),
        agentNames: Object.fromEntries(agentNames),
        handovers: this.handovers(lead, activity, agentNames),
        link:
          lead.linkStatus === 'CONFIRMED' && lead.clientId
            ? {
                clientId: seesClients ? lead.clientId : null,
                clientName: linkedClient?.name ?? null,
                linkedAt: lead.linkedAt,
              }
            : null,
        ...(await this.permissions(actor, lead, scope, db, {
          canWork,
          manages,
          seesNotes: activity.seesNotes,
        })),
      };
    });
  }

  /** The notes, comments, tasks and history of a lead, as far as this person reads them. */
  private async loadActivity(
    actor: Actor,
    lead: Lead,
    scope: Scope,
    db: EntityManager,
  ): Promise<LeadActivity> {
    const owned = { tenantId: scope.tenantId, leadId: lead.id };
    // Decided 29/11/2026: the notes are the assignee's own; the director and Admin read them
    const seesNotes = this.leadAccess.seesNotes(actor, lead);
    const interactions = seesNotes ? await leadInteractions(db, owned) : [];
    const comments = await leadComments(db, owned);
    const tasks = await this.taskStore.get().tasksOfLead(db, owned);
    const history = (await leadHistory(db, owned)).filter(
      // An edited or deleted note keeps its text in the history, so it is the notes' to show
      (item) => seesNotes || !NOTE_HISTORY.includes(item.field),
    );
    return { seesNotes, interactions, comments, tasks, history };
  }

  /** The names the page shows (people, agents, campaign, linked client) and the GA's deadline. */
  private async loadPeople(
    actor: Actor,
    lead: Lead,
    scope: Scope,
    { interactions, comments, tasks, history }: LeadActivity,
    db: EntityManager,
  ) {
    const userIds = [
      ...interactions.flatMap((item) => item.createdBy ?? []),
      ...comments.flatMap((item) => [
        item.authorUserId,
        ...(item.mentions ?? []),
      ]),
      ...tasks.flatMap((item) => item.doneBy ?? []),
      ...history.map((item) => item.changedBy),
      ...(lead.assignedBy ? [lead.assignedBy] : []),
    ];
    const users = await userNames(db, scope.tenantId, [...new Set(userIds)]);
    const agentCodes = history
      .filter((item) => item.field === 'assignee')
      .flatMap((item) => [item.oldValue, item.newValue])
      .filter((code): code is string => !!code);
    if (lead.assignedAgentCode) agentCodes.push(lead.assignedAgentCode);
    const agentNames = await this.agents.namesByCode(scope, agentCodes, db);
    const campaign = lead.campaignId
      ? (
          await this.campaignStore
            .get()
            .campaignNames(db, scope, [lead.campaignId])
        ).get(lead.campaignId)
      : undefined;
    const { ms } = await this.deadlines.deadline(scope, db);
    // CUS-5 + PDP-4: someone without a client book does not see client pages, so the client a lead
    // became stays a fact without its id or name. Admin has one since 27/11/2026.
    const seesClients = hasClientBook(actor);
    // LEAD-32: the client this lead became; the clients module owns that table
    const [linkedClient] =
      seesClients && lead.linkStatus === 'CONFIRMED' && lead.clientId
        ? await this.clientNames.nameOf(db, scope, lead.clientId)
        : [];
    return { users, agentNames, campaign, ms, seesClients, linkedClient };
  }

  /** The lead's own fields on the page, with the phone as this person may see it. */
  private async leadFields(
    actor: Actor,
    lead: Lead,
    db: EntityManager,
    line: readonly string[],
    flags: { isNew: boolean; newComment: boolean; ms: number },
  ) {
    // PDP-3 (03/12/2026): email and street address are contact data like the phone
    const shown = (value: string | null) =>
      this.leadAccess.contactFor(actor, lead, value, line);
    return {
      id: lead.id,
      fullName: lead.fullName,
      phone: this.leadAccess.phoneFor(actor, lead, line),
      email: shown(lead.email),
      gender: lead.gender,
      dob: lead.dob,
      age: lead.age,
      province: lead.province,
      source: lead.source,
      phoneSource: lead.phoneSource,
      leadDate: lead.leadDate,
      registeredAt: lead.registeredAt,
      productInterest: lead.productInterest,
      // TENANT-5: the catalogue product, by code and name
      productCode: lead.productCode,
      productName: lead.productCode
        ? ((await this.products.byCode(db, [lead.productCode])).get(
            lead.productCode,
          )?.productName ?? null)
        : null,
      productSecondary: lead.productSecondary,
      valueVnd: numberOf(lead.valueVnd),
      refLink: lead.refLink,
      extraInfo: lead.extraInfo,
      // Decided 26/11/2026: the place after 1/7/2025, with its names
      provinceCode: lead.provinceCode,
      provinceName: this.geo.province(lead.provinceCode)?.name ?? null,
      wardCode: lead.wardCode,
      wardName: this.geo.ward(lead.wardCode)?.name ?? null,
      addressLine: shown(lead.addressLine),
      followUp10d: lead.followUp10d,
      followUp15d: lead.followUp15d,
      followUp20d: lead.followUp20d,
      handlingNote: lead.handlingNote,
      cdytStats: lead.cdytStats,
      cdytProfile: lead.cdytProfile,
      stage: lead.stage,
      interest: lead.interest,
      careStatus: lead.careStatus,
      progressNote: lead.progressNote,
      description: lead.description,
      origin: lead.origin,
      assignedAgentCode: lead.assignedAgentCode,
      assignedAt: lead.assignedAt,
      releasedAt: lead.releasedAt,
      releasedFrom: lead.releasedFrom,
      releaseReason: lead.releaseReason,
      firstContactAt: lead.firstContactAt,
      lastContactAt: lead.lastContactAt,
      nextActionAt: lead.nextActionAt,
      consentMarketing: lead.consentMarketing,
      applicationNo: lead.applicationNo,
      policyNo: lead.policyNo,
      campaignId: lead.campaignId,
      updatedAt: lead.updatedAt,
      isNew: flags.isNew,
      newComment: flags.newComment,
      overdue: isOverdue(lead, Date.now(), flags.ms),
    };
  }

  /** The notes, comments, tasks and history as the page shows them. */
  private activityView(
    actor: Actor,
    lead: Lead,
    { interactions, comments, tasks, history }: LeadActivity,
    seesClients: boolean,
    line: readonly string[],
  ) {
    return {
      interactions: interactions.map((item) => ({
        id: item.id,
        type: item.type,
        note: item.note,
        outcome: item.outcome,
        occurredAt: item.occurredAt,
        source: item.source,
        initial: item.initial,
        createdBy: item.createdBy,
        editedAt: item.editedAt,
        images: item.images,
      })),
      comments: comments.map((item) => ({
        id: item.id,
        body: item.body,
        authorUserId: item.authorUserId,
        mentions: item.mentions ?? [],
        createdAt: item.createdAt,
      })),
      tasks: tasks.map((item) => ({
        id: item.id,
        title: item.title,
        dueAt: item.dueAt,
        status: item.status,
        source: item.source,
        agentCode: item.agentCode,
        doneAt: item.doneAt,
        doneBy: item.doneBy,
      })),
      history: history.map((item) => {
        // LEAD-20 + PDP-3: a merge row keeps the merged lead's number, so it is masked too, as are
        // the old and new email and street address (decided 04/12/2026).
        // CUS-5 + PDP-4: the linked client's name only for someone who sees client pages
        const mask = (value: string | null) =>
          !value
            ? value
            : CONTACT_HISTORY_FIELDS.includes(item.field) &&
                !this.leadAccess.seesPhone(actor, lead, line)
              ? maskPhone(value)
              : item.field === 'client' && !seesClients
                ? null
                : value;
        return {
          id: item.id,
          field: item.field,
          oldValue: mask(item.oldValue),
          newValue: mask(item.newValue),
          note: item.note,
          imported: !!item.importId,
          changedBy: item.changedBy,
          changedAt: item.changedAt,
        };
      }),
    };
  }

  /** LEAD-28: who looked after the lead, and when, with their names. */
  private handovers(
    lead: Lead,
    { history, interactions }: LeadActivity,
    agentNames: Map<string, string>,
  ) {
    return handoverHistory({
      rows: history.filter((item) => item.field === 'assignee'),
      contacts: interactions.filter((item) =>
        (CONTACT_TYPES as readonly string[]).includes(item.type),
      ),
      currentAgent: lead.assignedAgentCode,
      createdAt: lead.createdAt,
      assignedAt: lead.assignedAt,
      now: new Date(),
    }).map((item) => ({
      ...item,
      name: agentNames.get(item.agentCode) ?? null,
    }));
  }

  /** What this person may do on the lead page. */
  private async permissions(
    actor: Actor,
    lead: Lead,
    scope: Scope,
    db: EntityManager,
    known: { canWork: boolean; manages: boolean; seesNotes: boolean },
  ) {
    const { canWork, manages, seesNotes } = known;
    return {
      // LEAD-32: from PROPOSAL on, or once won; not a line manager's (requireLinkable)
      canLink: this.leadAccess.canWork(actor, lead) && canLinkLead(lead),
      canWork,
      // Decided 29/11/2026: only the assignee writes notes and records contacts
      canNote: this.leadAccess.isAssignee(actor, lead),
      seesNotes,
      // Decided 26/11/2026: tasks are shared with the lead's supporters
      canContribute:
        canWork ||
        (await this.leadAccess.supportedBy(actor.id, [lead.id], db)).has(
          lead.id,
        ),
      canManage: manages,
      // Open question 4: a line manager moves the leads of their line; one they only support is
      // not theirs to move (26/11/2026)
      canAssign:
        manages ||
        (this.leadAccess.assignsInLine(actor) &&
          (await this.leadAccess.inReach(actor, lead, db))),
      // LEAD-14: the lock follows the flag of the value in the GA's catalogue
      interestLocked:
        !manages &&
        (await this.leadOptions.isFinalInterest(scope, lead.interest, db)),
    };
  }
}
