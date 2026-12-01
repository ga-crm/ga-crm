import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../common/errors.js';
import { isId } from '../../common/pagination.js';
import type { Actor, Scope } from '../../common/rbac.js';
import { rowsOf } from '../../core/persistence/sql.js';
import { TenantDb } from '../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { AiModelFactory } from './ai-chat-models.js';
import {
  MAX_MEMORIES,
  MEMORY_PROMPT,
  memoryList,
  parseMemoryChanges,
  safeMemory,
} from './ai-memory.js';
import type { Memory, MemoryKind } from './ai-memory.js';
import { providerOf } from './ai-providers.js';
import { Pseudonymizer } from './ai-pseudonymizer.js';
import type { PseudonymMap } from './ai-pseudonymizer.js';
import { AiSettingsService } from './ai-settings.service.js';
import type { ModelRef } from './ai-settings.service.js';
import { usageOf } from './ai-usage.js';

/** A conversation is learnt from once nobody has written in it for this long. */
const IDLE_MINUTES = 30;
/** Conversations learnt from after one answer, so an answer never waits on many calls. */
const CONVERSATIONS_PER_RUN = 2;
/** Messages read from one conversation per run; the rest wait for the next run. */
const MESSAGES_PER_RUN = 40;

const FEEDBACK_NOTE: Record<string, string> = {
  WRONG: 'the user said this answer was wrong',
  NOT_HELPFUL: 'the user said this answer was not helpful',
  TOO_LONG: 'the user said this answer was too long',
  OTHER: 'the user did not like this answer',
};

export interface MemoryRow extends Memory {
  source: 'AI' | 'USER';
  updatedAt: Date;
}

const estimate = (chars: number) => Math.ceil(chars / 3);

/**
 * Slice 7e (decided 30/11/2026): the assistant learns about its user from their conversations
 * once those go quiet, and the user sees, edits and deletes what it learnt. Everything runs as the
 * user: memories are theirs alone (RESTRICTIVE policy on `app_user()`, AI-7).
 */
@Injectable()
export class AiMemoryService {
  private readonly logger = new Logger(AiMemoryService.name);

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly settings: AiSettingsService,
    private readonly models: AiModelFactory,
  ) {}

  private own<T>(
    actor: Actor,
    work: (db: EntityManager, scope: Scope) => Promise<T>,
  ): Promise<T> {
    if (!actor.tenantId) throw forbidden();
    const scope = { tenantId: actor.tenantId };
    return this.tenantDb.run(scope, async (db) => {
      await db.query(`SELECT set_config('app.user_id', $1, true)`, [actor.id]);
      return work(db, scope);
    });
  }

  /** The user's memories, newest first; `db` must already be pinned to the user. */
  rows(db: EntityManager, userId: string): Promise<MemoryRow[]> {
    return rowsOf<MemoryRow>(
      db,
      `SELECT id, kind, content, source, updated_at AS "updatedAt" FROM ai_memories
        WHERE user_id = $1 ORDER BY updated_at DESC, id LIMIT ${MAX_MEMORIES}`,
      [userId],
    );
  }

  /** GET /ai/memories: what the assistant remembers, and whether it is learning. */
  list(actor: Actor) {
    return this.own(actor, async (db) => {
      const [preference] = await rowsOf<{ memory: boolean }>(
        db,
        `SELECT memory FROM ai_preferences WHERE user_id = $1`,
        [actor.id],
      );
      return {
        learning: preference?.memory ?? true,
        max: MAX_MEMORIES,
        items: await this.rows(db, actor.id),
      };
    });
  }

  private assertSafe(content: string): void {
    if (!safeMemory(content))
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.AiMemoryUnsafe);
  }

  private record(
    db: EntityManager,
    scope: Scope,
    actor: Actor,
    action: AuditAction,
    id: string | null,
    meta: Record<string, unknown>,
  ) {
    // Rule 4: never the memory's text
    return this.audit.record(
      {
        tenantId: scope.tenantId,
        userId: actor.id,
        action,
        entity: 'ai_memory',
        ...(id ? { entityId: id } : {}),
        meta,
      },
      db,
    );
  }

  /** POST /ai/memories: the user tells the assistant something to remember. */
  add(actor: Actor, kind: MemoryKind, content: string) {
    const text = content.trim();
    this.assertSafe(text);
    return this.own(actor, async (db, scope) => {
      if ((await this.rows(db, actor.id)).length >= MAX_MEMORIES)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.AiMemoryFull);
      const [row] = await rowsOf<{ id: string }>(
        db,
        `INSERT INTO ai_memories (tenant_id, user_id, kind, content, source)
         VALUES ($1, $2, $3, $4, 'USER') RETURNING id`,
        [scope.tenantId, actor.id, kind, text],
      );
      await this.record(db, scope, actor, AuditAction.Create, row.id, {
        kind,
        by: 'USER',
      });
      return { id: row.id };
    });
  }

  /** PATCH /ai/memories/{id}: the user corrects a memory. */
  update(actor: Actor, id: string, kind: MemoryKind, content: string) {
    if (!isId(id)) throw notFound();
    const text = content.trim();
    this.assertSafe(text);
    return this.own(actor, async (db, scope) => {
      const updated = await rowsOf<{ id: string }>(
        db,
        `UPDATE ai_memories SET kind = $3, content = $4, source = 'USER'
          WHERE id = $1 AND user_id = $2 RETURNING id`,
        [id, actor.id, kind, text],
      );
      if (updated.length === 0) throw notFound();
      await this.record(db, scope, actor, AuditAction.Update, id, {
        kind,
        by: 'USER',
      });
    });
  }

  /** DELETE /ai/memories/{id} */
  remove(actor: Actor, id: string) {
    if (!isId(id)) throw notFound();
    return this.own(actor, async (db, scope) => {
      const deleted = await rowsOf<{ id: string }>(
        db,
        `DELETE FROM ai_memories WHERE id = $1 AND user_id = $2 RETURNING id`,
        [id, actor.id],
      );
      if (deleted.length === 0) throw notFound();
      await this.record(db, scope, actor, AuditAction.Delete, id, { by: 'USER' });
    });
  }

  /** DELETE /ai/memories: forget everything (decided 30/11/2026, Q-M3). */
  removeAll(actor: Actor) {
    return this.own(actor, async (db, scope) => {
      const deleted = await rowsOf<{ id: string }>(
        db,
        `DELETE FROM ai_memories WHERE user_id = $1 RETURNING id`,
        [actor.id],
      );
      if (deleted.length > 0)
        await this.record(db, scope, actor, AuditAction.Delete, null, {
          by: 'USER',
          all: true,
          count: deleted.length,
        });
      return { deleted: deleted.length };
    });
  }

  /**
   * Learns from the user's conversations that went quiet, on the GA's fast model. Runs after an
   * answer (the user is back, so their memory is about to be used), at most a few conversations at
   * a time. A fast model not cleared for CRM data never reads the conversations (decided 30/11/2026).
   */
  async learn(actor: Actor, fast: ModelRef, skip: string): Promise<number> {
    if (providerOf(fast.provider)?.crmData !== true) return 0;
    if (!actor.tenantId) return 0;
    const scope = { tenantId: actor.tenantId };
    const key = await this.settings.resolveKey(scope, fast.provider);
    if (!key) return 0;
    const quiet = await this.own(actor, (db) =>
      rowsOf<{
        id: string;
        pseudonyms: PseudonymMap;
        learntUntil: string | null;
        updatedAt: Date;
      }>(
        db,
        `SELECT c.id, c.pseudonyms, c.learnt_until::text AS "learntUntil", c.updated_at AS "updatedAt"
           FROM ai_conversations c
           JOIN LATERAL (
             SELECT max(m.created_at) AS last FROM ai_messages m WHERE m.conversation_id = c.id
           ) latest ON true
          WHERE c.user_id = $1 AND c.id <> $2
            -- Quiet: its last message is old enough, and newer than what was learnt
            AND latest.last < now() - interval '${IDLE_MINUTES} minutes'
            AND latest.last > coalesce(c.learnt_until, '-infinity'::timestamptz)
          ORDER BY latest.last LIMIT ${CONVERSATIONS_PER_RUN}`,
        [actor.id, skip],
      ),
    );
    let changed = 0;
    for (const conversation of quiet)
      changed += await this.learnFrom(actor, fast, key.key, conversation);
    return changed;
  }

  private async learnFrom(
    actor: Actor,
    fast: ModelRef,
    apiKey: string,
    conversation: {
      id: string;
      pseudonyms: PseudonymMap;
      /** As text, to the microsecond: a JS Date would cut it and re-read the last message. */
      learntUntil: string | null;
      updatedAt: Date;
    },
  ): Promise<number> {
    const { messages, current } = await this.own(actor, async (db) => ({
      messages: await rowsOf<{
        role: 'USER' | 'ASSISTANT';
        content: string;
        feedback: string | null;
        feedbackReason: string | null;
        at: string;
      }>(
        db,
        `SELECT role, content, feedback, feedback_reason AS "feedbackReason",
                created_at::text AS at
           FROM ai_messages
          WHERE conversation_id = $1 AND created_at > coalesce($2, '-infinity'::timestamptz)
          ORDER BY created_at, id LIMIT ${MESSAGES_PER_RUN}`,
        [conversation.id, conversation.learntUntil],
      ),
      current: await this.rows(db, actor.id),
    }));
    const markLearnt = (until: Date | string) =>
      this.own(actor, (db) =>
        db.query(`UPDATE ai_conversations SET learnt_until = $2 WHERE id = $1`, [
          conversation.id,
          until,
        ]),
      );
    if (messages.length === 0) {
      await markLearnt(conversation.updatedAt);
      return 0;
    }
    // AI-19: the user's words are pseudonymised like every text that leaves the platform
    const names = new Pseudonymizer(conversation.pseudonyms);
    const transcript = messages
      .map((message) => {
        if (message.role === 'USER')
          return `User: ${names.scrub(message.content)}`;
        const note =
          message.feedback === 'DOWN'
            ? ` (${FEEDBACK_NOTE[message.feedbackReason ?? 'OTHER'] ?? FEEDBACK_NOTE.OTHER})`
            : message.feedback === 'UP'
              ? ' (the user liked this answer)'
              : '';
        return `Assistant${note}: ${message.content.slice(0, 1500)}`;
      })
      .join('\n');
    const reply = await this.models
      .create({
        provider: fast.provider,
        apiKey,
        model: fast.model,
        tier: 'FAST',
        maxTokens: 800,
      })
      .invoke([
        new SystemMessage(MEMORY_PROMPT),
        new HumanMessage(
          `Current memory:\n${memoryList(current)}\n\nConversation:\n${transcript}`,
        ),
      ]);
    const changes = parseMemoryChanges(reply.text, current);
    const usage = usageOf(fast.provider, reply);
    const until = messages.at(-1)!.at;
    await this.own(actor, async (db, scope) => {
      for (const item of changes.add) {
        const [row] = await rowsOf<{ id: string }>(
          db,
          `INSERT INTO ai_memories (tenant_id, user_id, kind, content, source, source_conversation_id)
           VALUES ($1, $2, $3, $4, 'AI', $5) RETURNING id`,
          [scope.tenantId, actor.id, item.kind, item.content, conversation.id],
        );
        await this.record(db, scope, actor, AuditAction.Create, row.id, {
          kind: item.kind,
          by: 'AI',
          conversationId: conversation.id,
        });
      }
      for (const item of changes.update) {
        await db.query(
          `UPDATE ai_memories SET content = $3, source = 'AI', source_conversation_id = $4
            WHERE id = $1 AND user_id = $2`,
          [item.id, actor.id, item.content, conversation.id],
        );
        await this.record(db, scope, actor, AuditAction.Update, item.id, {
          by: 'AI',
          conversationId: conversation.id,
        });
      }
      for (const id of changes.delete) {
        await db.query(`DELETE FROM ai_memories WHERE id = $1 AND user_id = $2`, [
          id,
          actor.id,
        ]);
        await this.record(db, scope, actor, AuditAction.Delete, id, {
          by: 'AI',
          conversationId: conversation.id,
        });
      }
      await db.query(`UPDATE ai_conversations SET learnt_until = $2 WHERE id = $1`, [
        conversation.id,
        until,
      ]);
      await db.query(
        `INSERT INTO ai_usage
           (tenant_id, user_id, conversation_id, agent_kind, feature, tier, provider, model,
            input_tokens, cache_read_tokens, cache_write_tokens, output_tokens,
            reasoning_tokens, estimated)
         SELECT $1, $2, $3, agent_kind, 'MEMORY', 'FAST', $4, $5, $6, $7, $8, $9, $10, $11
           FROM ai_conversations WHERE id = $3`,
        [
          scope.tenantId,
          actor.id,
          conversation.id,
          fast.provider,
          fast.model,
          usage?.input ?? estimate(MEMORY_PROMPT.length + transcript.length),
          usage?.cacheRead ?? 0,
          usage?.cacheWrite ?? 0,
          usage?.output ?? estimate(reply.text.length),
          usage?.reasoning ?? 0,
          !usage,
        ],
      );
    });
    const total =
      changes.add.length + changes.update.length + changes.delete.length;
    if (total > 0)
      this.logger.log(`Learnt ${total} memory changes from a conversation`);
    return total;
  }
}
