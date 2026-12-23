import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import type { AddCommentDto } from '../../leads/leads.api.js';
import {
  NotificationsService,
  TeamActivityService,
} from '../../notifications/notifications.api.js';
import { ClientAccess } from '../shared/client.access.js';
import { saveComment, seenClientOwners } from './care.queries.js';

/** CMT-5: comments on a client, and the people they may mention. */
@Injectable()
export class ClientCommentsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly team: TeamActivityService,
  ) {}

  /** The client, if this person sees it: 403 for roles without a client book, else 404. */
  private async visibleClient(
    actor: Actor,
    clientId: string,
    db: EntityManager,
  ) {
    const scope = this.access.scopeOf(actor);
    const reach = await this.access.reach(actor, db);
    const client = await seenClientOwners(db, scope, reach, clientId);
    if (!client) throw notFound();
    return { scope, client };
  }

  /** CMT-5: up to 8 people who see the client, for the @ picker. */
  async mentionable(actor: Actor, clientId: string, q?: string) {
    return this.tenantDb.run(this.access.scopeOf(actor), async (db) => {
      const { scope } = await this.visibleClient(actor, clientId, db);
      const people = await this.notifications.activeActors(
        scope,
        { q, except: actor.id, limit: 50 },
        db,
      );
      const items: { id: string; name: string; agentCode: string | null }[] =
        [];
      for (const person of people) {
        if (items.length === 8) break;
        if (await this.access.visibleTo(person, clientId, db))
          items.push({
            id: person.id,
            name: person.name,
            agentCode: person.agentCode ?? null,
          });
      }
      return { items };
    });
  }

  /**
   * CMT-5: whoever sees the client may comment (a manager coaching their line, the owner replying).
   * The owners hear about it, the people mentioned hear it first-hand.
   */
  async addComment(actor: Actor, clientId: string, dto: AddCommentDto) {
    return this.tenantDb.run(this.access.scopeOf(actor), async (db) => {
      const { scope, client } = await this.visibleClient(actor, clientId, db);
      const mentions = [...new Set(dto.mentions ?? [])].filter(
        (id) => id !== actor.id,
      );
      if (mentions.length > 0) {
        const people = await this.notifications.activeActors(
          scope,
          { ids: mentions },
          db,
        );
        // One at a time: the transaction's connection runs one query at a time
        const visible: boolean[] = [];
        for (const person of people)
          visible.push(await this.access.visibleTo(person, clientId, db));
        if (people.length !== mentions.length || visible.includes(false))
          throw new ApiException(
            HttpStatus.BAD_REQUEST,
            ErrorCode.MentionNotVisible,
          );
      }
      const owners = await this.notifications.usersByAgent(
        scope,
        client.ownerAgentCodes ?? [],
        db,
      );
      const comment = await saveComment(db, {
        tenantId: scope.tenantId,
        clientId,
        authorUserId: actor.id,
        body: dto.body,
        mentions: mentions.length > 0 ? mentions : null,
        createdAt: new Date(),
      });
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'client_comment',
          entityId: comment.id,
          meta: { clientId, mentions: mentions.length },
        },
        db,
      );
      // Decided 10/12/2026 (owner): the comments sit on the client's main tab; `?tab=comments` opens
      // it and brings them into view (fixed 15/12/2026: the link went to the care tab)
      const link = `/clients/${clientId}?tab=comments`;
      if (mentions.length > 0)
        await this.notifications.notifyLater(
          scope,
          mentions,
          { type: 'MENTION', data: { clientId }, link },
          db,
        );
      const skip = new Set([actor.id, ...mentions]);
      const told = [...owners.values()].filter((user) => !skip.has(user));
      if (told.length > 0)
        await this.notifications.notifyLater(
          scope,
          told,
          { type: 'CLIENT_COMMENT', data: { clientId }, link },
          db,
        );
      // Decided 15/12/2026, 23/12/2026: the author's managers, and the director and Admin when a
      // UM or BM comments on someone else's client, unless already told
      const holders = client.ownerAgentCodes ?? [];
      await this.team.commented(
        actor,
        { clientId },
        {
          except: [...mentions, ...told],
          ofOthers:
            holders.length > 0 && !holders.includes(actor.agentCode ?? ''),
        },
        db,
      );
      return { id: comment.id };
    });
  }
}
