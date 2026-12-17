import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager, SelectQueryBuilder } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { Permission, Role } from '../../../common/rbac.js';
import { AccessService, seesPhoneOf } from '../../access/access.api.js';
import { AgentsService } from '../../agents/agents.api.js';
import type { Lead } from './lead.entities.js';
import { maskPhone } from './lead.rules.js';
import {
  leadWithId,
  liveLeads,
  phoneHolder,
  supportedLeadIds,
  withinView,
} from './lead.queries.js';

/**
 * Who sees a lead (LEAD-6), who works on it (LEAD-7), who sees its phone (PDP-3) and who writes
 * its notes. Every capability of the module asks here before it reads or changes a lead.
 */
@Injectable()
export class LeadAccess {
  constructor(
    private readonly access: AccessService,
    private readonly agents: AgentsService,
  ) {}

  scopeOf(actor: Actor): Scope {
    if (!actor.tenantId) throw forbidden();
    return { tenantId: actor.tenantId };
  }

  /** LEAD-40, LEAD-41, PDP-6: deleting, restoring and merging are for lead managers. */
  managerScopeOf(actor: Actor): Scope {
    if (!actor.tenantId) throw forbidden();
    // PERM-4: the API checks it even though the controller does too
    if (!actor.permissions.includes(Permission.LeadsManage)) throw forbidden();
    return { tenantId: actor.tenantId };
  }

  manages(actor: Actor): boolean {
    return actor.permissions.includes(Permission.LeadsManage);
  }

  /**
   * Open question 4 (decided 14/11/2026): a line manager (GAD, BM, UM with `leads.assign_line`)
   * reassigns leads among the agents of their own line. Returns that line, or null for a lead
   * manager, who reaches the whole GA (LEAD-21). Anyone else may not assign.
   */
  async assignLine(actor: Actor, db: EntityManager): Promise<string[] | null> {
    if (this.manages(actor)) return null;
    if (!this.assignsInLine(actor)) throw forbidden();
    return this.agents.scopeCodes(actor, db);
  }

  assignsInLine(actor: Actor): boolean {
    return (
      actor.permissions.includes(Permission.LeadsAssignLine) &&
      actor.reach === 'DOWNLINE' &&
      !!actor.agentCode
    );
  }

  /** LEAD-6: limits a lead query to what this person sees. */
  async visible(
    builder: SelectQueryBuilder<Lead>,
    actor: Actor,
    db: EntityManager,
    options: { reachOnly?: boolean } = {},
  ): Promise<SelectQueryBuilder<Lead>> {
    const codes = await this.access.leadAgentCodes(actor, db);
    return withinView(builder, codes, actor.id, options.reachOnly);
  }

  /** LEAD-6: the live leads this person sees. */
  visibleLeads(
    actor: Actor,
    db: EntityManager,
    options: { reachOnly?: boolean } = {},
  ): Promise<SelectQueryBuilder<Lead>> {
    return this.visible(liveLeads(db, this.scopeOf(actor)), actor, db, options);
  }

  /** LEAD-6: whether the lead is in the person's own reach, not only theirs to support. */
  async inReach(
    actor: Actor,
    lead: Pick<Lead, 'assignedAgentCode'>,
    db: EntityManager,
  ): Promise<boolean> {
    const codes = await this.access.leadAgentCodes(actor, db);
    return (
      codes === null ||
      (!!lead.assignedAgentCode && codes.includes(lead.assignedAgentCode))
    );
  }

  /** Decided 26/11/2026: the leads among these that this user supports. */
  supportedBy(
    userId: string,
    leadIds: string[],
    db: EntityManager,
  ): Promise<Set<string>> {
    return supportedLeadIds(db, userId, leadIds);
  }

  /**
   * Decided 26/11/2026: who adds and removes a lead's supporters: whoever works the lead (LEAD-7),
   * or a line manager for a lead of their own line.
   */
  /**
   * Decided 29/11/2026: only the GA director and Admin add or remove a lead's supporters; whoever
   * works the lead asks them for one (a SUPPORT request).
   */
  // eslint-disable-next-line @typescript-eslint/require-await
  async managesSupport(
    actor: Actor,
    _lead: Pick<Lead, 'assignedAgentCode'>,
    _db: EntityManager,
  ): Promise<boolean> {
    return actor.roles.includes(Role.GAD) || actor.roles.includes(Role.Admin);
  }

  /**
   * Decided 15/12/2026 (owner): the agent codes of this person's line (their own and, for a line
   * manager, everyone below them), whose leads they work on and whose contact data they see. Pass
   * it as `line` to `canWork`, `seesPhone`, `phoneFor` and `contactFor`; left out, those treat the
   * person as working only their own leads.
   */
  lineOf(actor: Actor, db: EntityManager): Promise<string[]> {
    return this.access.lineCodes(actor, db);
  }

  /** LEAD-7. Changed 15/12/2026 (owner): a line manager works on the leads of their line too. */
  canWork(
    actor: Actor,
    lead: Pick<Lead, 'assignedAgentCode'>,
    line: readonly string[] = [],
  ): boolean {
    return (
      this.manages(actor) ||
      (!!actor.agentCode &&
        !!lead.assignedAgentCode &&
        (lead.assignedAgentCode === actor.agentCode ||
          line.includes(lead.assignedAgentCode)))
    );
  }

  /**
   * PDP-3, changed 03/12/2026: only whoever the lead is assigned to sees its phone, and since
   * 09/12/2026 the GA director, and since 15/12/2026 the line manager of that agent (`line`). A lead
   * manager (Admin) and a supporter get it masked.
   */
  seesPhone(
    actor: Actor,
    lead: Pick<Lead, 'assignedAgentCode'>,
    line: readonly string[] = [],
  ): boolean {
    return seesPhoneOf(actor, [lead.assignedAgentCode], line);
  }

  phoneFor(
    actor: Actor,
    lead: Pick<Lead, 'assignedAgentCode' | 'phone'>,
    line: readonly string[] = [],
  ): string {
    return this.seesPhone(actor, lead, line)
      ? lead.phone
      : maskPhone(lead.phone);
  }

  /** PDP-3 (03/12/2026): any other contact field of the lead (email, street address), the same way. */
  contactFor(
    actor: Actor,
    lead: Pick<Lead, 'assignedAgentCode'>,
    value: string | null,
    line: readonly string[] = [],
  ): string | null {
    return value && !this.seesPhone(actor, lead, line)
      ? maskPhone(value)
      : value;
  }

  async requireVisible(
    actor: Actor,
    id: string,
    db: EntityManager,
  ): Promise<Lead> {
    const scope = this.scopeOf(actor);
    if (!isId(id)) throw notFound();
    const lead = await leadWithId(
      await this.visible(liveLeads(db, scope), actor, db),
      id,
    );
    // TEN-3: another GA's lead, and one outside the actor's branch, both look missing
    if (!lead) throw notFound();
    return lead;
  }

  /** LEAD-32: the lead this person may work on (404 unseen, 403 lead_not_yours). */
  async requireWorkable(
    actor: Actor,
    id: string,
    db: EntityManager,
  ): Promise<Lead> {
    const lead = await this.requireVisible(actor, id, db);
    if (!this.canWork(actor, lead, await this.lineOf(actor, db)))
      throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.LeadNotYours);
    return lead;
  }

  /**
   * LEAD-32, decided 15/12/2026: linking a lead to a client, or turning it into one, writes on the
   * client side, which a line manager only reads for their line (CUS-6). So it stays with whoever
   * the lead is assigned to and lead managers (404 unseen, 403 lead_not_yours).
   */
  async requireLinkable(
    actor: Actor,
    id: string,
    db: EntityManager,
  ): Promise<Lead> {
    const lead = await this.requireVisible(actor, id, db);
    if (!this.canWork(actor, lead))
      throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.LeadNotYours);
    return lead;
  }

  /** Decided 29/11/2026: the lead is given to this person's agent code. */
  isAssignee(actor: Actor, lead: Pick<Lead, 'assignedAgentCode'>): boolean {
    return !!actor.agentCode && lead.assignedAgentCode === actor.agentCode;
  }

  /**
   * Decided 29/11/2026: the notes and recorded contacts of a lead are its assignee's own record,
   * read by the GA director and Admin too. Changed 17/12/2026 (owner): the care log is how the
   * director and the line managers watch their agents, so the line manager of the assignee
   * (`line`) and the lead's supporters, who write in it, read it as well.
   */
  seesNotes(
    actor: Actor,
    lead: Pick<Lead, 'assignedAgentCode'>,
    line: readonly string[] = [],
    supporting = false,
  ): boolean {
    return (
      this.isAssignee(actor, lead) ||
      actor.roles.includes(Role.GAD) ||
      actor.roles.includes(Role.Admin) ||
      (!!lead.assignedAgentCode && line.includes(lead.assignedAgentCode)) ||
      supporting
    );
  }

  /** `seesNotes` for one lead, reading the actor's line and whether they support it. */
  async seesNotesOf(
    actor: Actor,
    lead: Pick<Lead, 'id' | 'assignedAgentCode'>,
    db: EntityManager,
  ): Promise<boolean> {
    if (this.seesNotes(actor, lead)) return true;
    const line = await this.lineOf(actor, db);
    return this.seesNotes(
      actor,
      lead,
      line,
      (await this.supportedBy(actor.id, [lead.id], db)).has(lead.id),
    );
  }

  /**
   * Decided 17/12/2026 (owner): who writes the care log of a lead: whoever holds it and its
   * supporters, never a manager in their place (404 unseen, 403 lead_not_yours).
   */
  async requireCareGiver(
    actor: Actor,
    id: string,
    db: EntityManager,
  ): Promise<Lead> {
    const lead = await this.requireVisible(actor, id, db);
    if (
      !this.isAssignee(actor, lead) &&
      !(await this.supportedBy(actor.id, [lead.id], db)).has(lead.id)
    )
      throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.LeadNotYours);
    return lead;
  }

  /** Decided 29/11/2026: only the assignee writes notes and records contacts (403 otherwise). */
  async requireAssignee(
    actor: Actor,
    id: string,
    db: EntityManager,
  ): Promise<Lead> {
    const lead = await this.requireVisible(actor, id, db);
    if (!this.isAssignee(actor, lead))
      throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.LeadNotYours);
    return lead;
  }

  /**
   * Decided 26/11/2026: the assignee and the lead's supporters work on it together. A supporter
   * (a mentor, say) shares its tasks (notes are the assignee's own since 29/11/2026); the lead's own fields, its status and the
   * record of contacts stay with whoever works it (LEAD-7), and its phone stays masked (PDP-3).
   */
  async requireContributor(
    actor: Actor,
    id: string,
    db: EntityManager,
  ): Promise<Lead> {
    const lead = await this.requireVisible(actor, id, db);
    if (
      !this.canWork(actor, lead, await this.lineOf(actor, db)) &&
      !(await this.supportedBy(actor.id, [lead.id], db)).has(lead.id)
    )
      throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.LeadNotYours);
    return lead;
  }

  /** CMT-5: whether another user would see this lead (LEAD-6). */
  async seesLead(
    other: Actor,
    lead: Lead,
    db: EntityManager,
  ): Promise<boolean> {
    if (await this.inReach(other, lead, db)) return true;
    // A supporter sees the lead too (decided 26/11/2026)
    return (await this.supportedBy(other.id, [lead.id], db)).has(lead.id);
  }

  /**
   * LEAD-1: one lead per phone. Decided 04/12/2026 (PDP-3): the conflict names the lead only to
   * whoever sees its phone: the agent who looks after it, since 09/12/2026 the GA director and,
   * since 15/12/2026, that agent's line manager.
   * Naming it to Admin, who opens every lead, would let them find whose customer a number is.
   */
  async phoneConflict(
    actor: Actor,
    scope: Scope,
    phone: string,
    db: EntityManager,
  ): Promise<ApiException | null> {
    const existing = await phoneHolder(db, scope.tenantId, phone);
    if (!existing) return null;
    const visible = seesPhoneOf(
      actor,
      [existing.assigned_agent_code],
      await this.lineOf(actor, db),
    );
    return new ApiException(
      HttpStatus.CONFLICT,
      ErrorCode.PhoneExists,
      visible ? { leadId: existing.id } : undefined,
    );
  }
}
