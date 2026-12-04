import { Injectable, Logger } from '@nestjs/common';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import type { AIMessage } from '@langchain/core/messages';
import type { Actor } from '../../../common/rbac.js';
import { AuditAction } from '../../audit/audit.api.js';
import { AiModelFactory } from '../adapters/ai-chat-model.adapter.js';
import { providerOf } from '../adapters/ai-providers.constants.js';
import { Pseudonymizer } from '../privacy/pseudonymizer.rules.js';
import { AiKeysService } from '../settings/ai-keys.service.js';
import type { ModelRef } from '../settings/ai-settings.rules.js';
import { AiUserDb } from '../shared/ai-user-db.service.js';
import { estimateTokens, usageOf } from '../usage/ai-usage.rules.js';
import {
  insertLearningUsage,
  insertMemory,
  markLearnt,
  memoriesOf,
  messagesToLearn,
  quietConversations,
  relearnMemory,
  deleteMemory,
} from './ai-memory.queries.js';
import type {
  LearningMessage,
  QuietConversation,
} from './ai-memory.queries.js';
import {
  MEMORY_PROMPT,
  memoryList,
  parseMemoryChanges,
} from './ai-memory.rules.js';
import type { MemoryChanges } from './ai-memory.rules.js';
import { AiMemoryService } from './ai-memory.service.js';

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

/**
 * Slice 7e (decided 30/11/2026): the assistant learns about its user from their conversations
 * once those go quiet, on the GA's fast model. Everything it sends is pseudonymised (AI-19), and
 * everything runs as the user (AI-7).
 */
@Injectable()
export class AiMemoryLearningService {
  private readonly logger = new Logger(AiMemoryLearningService.name);

  constructor(
    private readonly userDb: AiUserDb,
    private readonly memory: AiMemoryService,
    private readonly keys: AiKeysService,
    private readonly models: AiModelFactory,
  ) {}

  /**
   * Learns from the user's conversations that went quiet. Runs after an answer (the user is
   * back, so their memory is about to be used), at most a few conversations at a time. A fast
   * model not cleared for CRM data never reads the conversations (decided 30/11/2026).
   */
  async learn(actor: Actor, fast: ModelRef, skip: string): Promise<number> {
    if (providerOf(fast.provider)?.crmData !== true) return 0;
    if (!actor.tenantId) return 0;
    const scope = { tenantId: actor.tenantId };
    const key = await this.keys.resolveKey(scope, fast.provider);
    if (!key) return 0;
    const quiet = await this.userDb.run(actor, (db) =>
      quietConversations(
        db,
        actor.id,
        skip,
        IDLE_MINUTES,
        CONVERSATIONS_PER_RUN,
      ),
    );
    let changed = 0;
    for (const conversation of quiet)
      changed += await this.learnFrom(actor, fast, key.key, conversation);
    return changed;
  }

  /** One conversation: read what is new, ask the model what changes, write the changes. */
  private async learnFrom(
    actor: Actor,
    fast: ModelRef,
    apiKey: string,
    conversation: QuietConversation,
  ): Promise<number> {
    const { messages, current } = await this.userDb.run(actor, async (db) => ({
      messages: await messagesToLearn(db, conversation, MESSAGES_PER_RUN),
      current: await memoriesOf(db, actor.id),
    }));
    if (messages.length === 0) {
      await this.userDb.run(actor, (db) =>
        markLearnt(db, conversation.id, conversation.updatedAt),
      );
      return 0;
    }
    const transcript = this.transcript(conversation, messages);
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
    await this.save(actor, fast, conversation, messages.at(-1)!.at, changes, {
      reply,
      transcript,
    });
    const total =
      changes.add.length + changes.update.length + changes.delete.length;
    if (total > 0)
      this.logger.log(`Learnt ${total} memory changes from a conversation`);
    return total;
  }

  /** AI-19: the user's words are pseudonymised like every text that leaves the platform. */
  private transcript(
    conversation: QuietConversation,
    messages: LearningMessage[],
  ): string {
    const names = new Pseudonymizer(conversation.pseudonyms);
    return messages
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
  }

  /** The changes, the learnt mark and the usage row, in one transaction with their audit. */
  private save(
    actor: Actor,
    fast: ModelRef,
    conversation: QuietConversation,
    until: string,
    changes: MemoryChanges,
    call: { reply: AIMessage; transcript: string },
  ): Promise<void> {
    const usage = usageOf(fast.provider, call.reply);
    const by = { by: 'AI', conversationId: conversation.id };
    return this.userDb.run(actor, async (db, scope) => {
      for (const item of changes.add) {
        const id = await insertMemory(db, {
          tenantId: scope.tenantId,
          userId: actor.id,
          kind: item.kind,
          content: item.content,
          source: 'AI',
          conversationId: conversation.id,
        });
        await this.memory.record(db, scope, actor, AuditAction.Create, id, {
          kind: item.kind,
          ...by,
        });
      }
      for (const item of changes.update) {
        await relearnMemory(
          db,
          actor.id,
          item.id,
          item.content,
          conversation.id,
        );
        await this.memory.record(
          db,
          scope,
          actor,
          AuditAction.Update,
          item.id,
          by,
        );
      }
      for (const id of changes.delete) {
        await deleteMemory(db, actor.id, id);
        await this.memory.record(db, scope, actor, AuditAction.Delete, id, by);
      }
      await markLearnt(db, conversation.id, until);
      await insertLearningUsage(db, {
        tenantId: scope.tenantId,
        userId: actor.id,
        conversationId: conversation.id,
        provider: fast.provider,
        model: fast.model,
        input:
          usage?.input ??
          estimateTokens(MEMORY_PROMPT.length + call.transcript.length),
        cacheRead: usage?.cacheRead ?? 0,
        cacheWrite: usage?.cacheWrite ?? 0,
        output: usage?.output ?? estimateTokens(call.reply.text.length),
        reasoning: usage?.reasoning ?? 0,
        estimated: !usage,
      });
    });
  }
}
