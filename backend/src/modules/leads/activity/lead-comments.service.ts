import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import {
  NotificationsService,
  TeamActivityService,
} from '../../notifications/notifications.api.js';
import type { NotificationInput } from '../../notifications/notifications.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import type { Lead } from '../shared/lead.entities.js';
import { updateLead } from '../shared/lead.queries.js';
import type { AddCommentDto } from './lead-activity.dto.js';
import { saveComment } from './lead-activity.queries.js';

/** CMT-1, CMT-2, CMT-5: comments on a lead, and the people they may mention. */
@Injectable()
export class LeadCommentsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly team: TeamActivityService,
  ) {}

  /** CMT-5: up to 8 people who see the lead, for the @ picker. */
  async mentionable(actor: Actor, id: string, q?: string) {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const lead = await this.leadAccess.requireVisible(actor, id, db);
      const people = await this.notifications.activeActors(
        scope,
        { q, except: actor.id, limit: 50 },
        db,
      );
      const items: { id: string; name: string; agentCode: string | null }[] =
        [];
      for (const person of people) {
        if (items.length === 8) break;
        if (await this.leadAccess.seesLead(person, lead, db))
          items.push({
            id: person.id,
            name: person.name,
            agentCode: person.agentCode ?? null,
          });
      }
      return { items };
    });
  }

  /** CMT-5: everyone mentioned must be an active user of the GA who sees the lead. */
  private async checkMentions(
    actor: Actor,
    scope: Scope,
    lead: Lead,
    mentions: string[] | undefined,
    db: EntityManager,
  ): Promise<string[]> {
    const ids = [...new Set(mentions ?? [])].filter((id) => id !== actor.id);
    if (ids.length === 0) return [];
    const people = await this.notifications.activeActors(scope, { ids }, db);
    // One at a time: the transaction's connection runs one query at a time
    const visible: boolean[] = [];
    for (const person of people)
      visible.push(await this.leadAccess.seesLead(person, lead, db));
    if (people.length !== ids.length || visible.includes(false))
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.MentionNotVisible,
      );
    return ids;
  }

  /** CMT-1, CMT-2 and CMT-5: anyone who can see the lead, without touching updatedAt. */
  async addComment(actor: Actor, id: string, dto: AddCommentDto) {
    const scope = this.leadAccess.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const lead = await this.leadAccess.requireVisible(actor, id, db);
      const mentions = await this.checkMentions(
        actor,
        scope,
        lead,
        dto.mentions,
        db,
      );
      const now = new Date();
      const comment = await saveComment(db, {
        tenantId: lead.tenantId,
        leadId: lead.id,
        authorUserId: actor.id,
        body: dto.body,
        mentions: mentions.length > 0 ? mentions : null,
        createdAt: now,
      });
      await updateLead(
        db,
        { id: lead.id, tenantId: lead.tenantId },
        { lastCommentAt: now, lastCommentBy: actor.id },
      );
      await this.audit.record(
        {
          tenantId: lead.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'lead_comment',
          entityId: lead.id,
          meta: { mentions: mentions.length },
        },
        db,
      );
      const notice = (type: 'MENTION' | 'LEAD_COMMENT'): NotificationInput => ({
        type,
        data: { leadId: lead.id },
        // Decided 29/11/2026: comments have their own tab on the lead page
        link: `/leads/${lead.id}?tab=comments`,
      });
      // CMT-5: the people mentioned hear it first-hand
      if (mentions.length > 0)
        await this.notifications.notifyLater(scope, mentions, notice('MENTION'), db);
      // CMT-5 + NTF-2: the assignee hears about a comment by someone else
      if (lead.assignedAgentCode)
        await this.notifications.notifyAgentLater(
          scope,
          lead.assignedAgentCode,
          notice('LEAD_COMMENT'),
          { except: [actor.id, ...mentions], db },
        );
      // Decided 15/12/2026, 23/12/2026: the author's managers, and the director and Admin when a
      // UM or BM comments on someone else's lead, unless already told
      const assignee = lead.assignedAgentCode
        ? (
            await this.notifications.usersByAgent(
              scope,
              [lead.assignedAgentCode],
              db,
            )
          ).get(lead.assignedAgentCode)
        : undefined;
      await this.team.commented(
        actor,
        { leadId: lead.id },
        {
          except: [...mentions, ...(assignee ? [assignee] : [])],
          ofOthers:
            !!lead.assignedAgentCode &&
            lead.assignedAgentCode !== actor.agentCode,
        },
        db,
      );
      return { id: comment.id };
    });
  }
}
