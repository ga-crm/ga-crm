import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { ClientAccess } from '../../clients/clients.api.js';
import { LeadDetailService } from '../../leads/leads.api.js';
import { Pseudonymizer } from '../privacy/pseudonymizer.rules.js';
import { AiSettingsService } from '../settings/ai-settings.service.js';
import { readsCrm } from '../shared/ai.access.js';
import { AiUserDb } from '../shared/ai-user-db.service.js';
import { AI_AGENT_KINDS, AI_CONTEXTS, RECORD_CONTEXTS } from './ai-chat.dto.js';
import type { AiFeedbackDto, CreateAiConversationDto } from './ai-chat.dto.js';
import {
  conversationMessages,
  deleteConversation,
  deleteUserConversations,
  findConversation,
  insertConversation,
  listConversations,
  setFeedback,
} from './ai-chat.queries.js';
import type { ConversationRow } from './ai-chat.queries.js';

/** Section 17.13: "Trò chuyện trước" lists the 30 newest. */
const LIST_LIMIT = 30;

/**
 * Chapter 14: the user's conversations with the assistant. They are their owner's alone (AI-7),
 * and one about a lead or client opens only while the user sees that record (AI-5).
 */
@Injectable()
export class AiConversationsService {
  constructor(
    private readonly userDb: AiUserDb,
    private readonly audit: AuditService,
    private readonly settings: AiSettingsService,
    private readonly leadDetails: LeadDetailService,
    private readonly clientAccess: ClientAccess,
  ) {}

  /** One conversation of the user, or 404; `db` must be pinned to the user. */
  async require(
    db: EntityManager,
    actor: Actor,
    id: string,
    lock = false,
  ): Promise<ConversationRow> {
    if (!isId(id)) throw notFound();
    const row = await findConversation(db, actor.id, id, lock);
    if (!row) throw notFound();
    return row;
  }

  /** AI-5: a lead or client screen opens only on a record the user sees; 404 otherwise. */
  async assertSees(
    actor: Actor,
    context: string,
    ref: string | null,
  ): Promise<void> {
    if (!RECORD_CONTEXTS.includes(context)) return;
    if (!ref) throw notFound();
    if (context === 'LEAD') {
      await this.leadDetails.assertVisible(actor, ref);
      return;
    }
    if (!(await this.clientAccess.visibleTo(actor, ref))) throw notFound();
  }

  /** Section 17.13 GET /ai/agents: the assistants this user can open. */
  async agents(actor: Actor) {
    const scope = this.userDb.scopeOf(actor);
    const { enabled } = await this.settings.chatSettings(scope);
    return {
      enabled,
      items: AI_AGENT_KINDS.map((kind) => ({
        id: kind,
        kind,
        // Decided 30/11/2026: the administrator's assistant has no CRM screens
        contexts: readsCrm(actor) ? [...AI_CONTEXTS] : ['GENERAL'],
        quickPrompts: [],
      })),
    };
  }

  /** Section 17.13 GET /ai/conversations: the user's own on this screen, newest first. */
  list(actor: Actor, context = 'GENERAL', ref?: string) {
    return this.userDb.run(actor, async (db) => ({
      items: await listConversations(
        db,
        actor.id,
        context,
        ref ?? null,
        LIST_LIMIT,
      ),
    }));
  }

  /** Section 17.13 POST /ai/conversations */
  async create(actor: Actor, dto: CreateAiConversationDto) {
    const kinds: readonly string[] = AI_AGENT_KINDS;
    const contexts: readonly string[] = AI_CONTEXTS;
    const ref = RECORD_CONTEXTS.includes(dto.context)
      ? (dto.contextRef ?? null)
      : null;
    if (
      !kinds.includes(dto.agentId) ||
      !contexts.includes(dto.context) ||
      (dto.context !== 'GENERAL' && !readsCrm(actor))
    )
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.AiAgentUnavailable,
      );
    // AI-5: checked even before the assistant reads anything
    await this.assertSees(actor, dto.context, ref);
    return this.userDb.run(actor, async (db, scope) => {
      const id = await insertConversation(db, {
        tenantId: scope.tenantId,
        userId: actor.id,
        agentKind: dto.agentId,
        context: dto.context,
        contextRef: ref,
      });
      // Rule 4: no question or answer text in the audit trail
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'ai_conversation',
          entityId: id,
          meta: { agent: dto.agentId, context: dto.context },
        },
        db,
      );
      return { id };
    });
  }

  /** Section 17.13 GET /ai/conversations/{id}, with AI-20's token -> name map. */
  get(actor: Actor, id: string) {
    return this.userDb.run(actor, async (db) => {
      const { pseudonyms, summary, summaryUntil, ...conversation } =
        await this.require(db, actor, id);
      void summary;
      void summaryUntil;
      return {
        conversation,
        names: new Pseudonymizer(pseudonyms).names,
        messages: await conversationMessages(db, id),
      };
    });
  }

  /** Section 17.13 DELETE /ai/conversations/{id}. AI-36: the usage rows keep the counts. */
  remove(actor: Actor, id: string) {
    return this.userDb.run(actor, async (db, scope) => {
      await this.require(db, actor, id, true);
      await deleteConversation(db, id);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'ai_conversation',
          entityId: id,
        },
        db,
      );
    });
  }

  /** Decided 30/11/2026: a user can wipe their whole chat history at once. */
  removeAll(actor: Actor) {
    return this.userDb.run(actor, async (db, scope) => {
      const deleted = await deleteUserConversations(db, actor.id);
      if (deleted > 0)
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Delete,
            entity: 'ai_conversation',
            meta: { all: true, count: deleted },
          },
          db,
        );
      return { deleted };
    });
  }

  /**
   * Slice 7b-4: 👍 / 👎 on an answer, with a reason from a short list for 👎 (no free text, so no
   * personal data). Null clears it.
   */
  feedback(
    actor: Actor,
    conversationId: string,
    messageId: string,
    dto: AiFeedbackDto,
  ) {
    if (!isId(messageId)) throw notFound();
    return this.userDb.run(actor, async (db, scope) => {
      await this.require(db, actor, conversationId);
      const value = dto.value ?? null;
      const reason = value === 'DOWN' ? (dto.reason ?? null) : null;
      if (!(await setFeedback(db, conversationId, messageId, value, reason)))
        throw notFound();
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'ai_message',
          entityId: messageId,
          meta: { feedback: value, reason },
        },
        db,
      );
    });
  }
}
