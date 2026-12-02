import { Injectable } from '@nestjs/common';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import type { Actor } from '../../../common/rbac.js';
import { AiModelFactory } from '../adapters/ai-chat-model.adapter.js';
import { Pseudonymizer } from '../privacy/pseudonymizer.rules.js';
import { AiKeysService } from '../settings/ai-keys.service.js';
import { AiUserDb } from '../shared/ai-user-db.service.js';
import { insertUsage } from '../usage/ai-usage.queries.js';
import { estimateTokens, usageOf } from '../usage/ai-usage.rules.js';
import {
  messagesToSummarise,
  saveSummary,
  windowStart,
} from './ai-chat.queries.js';
import { AiConversationsService } from './ai-conversations.service.js';
import {
  HISTORY_TURNS,
  SUMMARY_BATCH,
  SUMMARY_PROMPT,
} from './ai-prompts.rules.js';
import type { PreparedTurn } from './ai-chat.types.js';

/**
 * Brings a conversation's running summary up to date with the messages that fell out of the
 * window, on the fast model. Everything it reads and writes is pseudonymised (AI-19).
 */
@Injectable()
export class AiSummaryService {
  constructor(
    private readonly userDb: AiUserDb,
    private readonly conversations: AiConversationsService,
    private readonly keys: AiKeysService,
    private readonly models: AiModelFactory,
  ) {}

  async summarise(actor: Actor, turn: PreparedTurn): Promise<void> {
    const { provider, model } = turn.tiers.FAST;
    const key = await this.keys.resolveKey(turn.scope, provider);
    if (!key) return;
    const conversationId = turn.conversation.id;
    const { older, names } = await this.userDb.run(actor, async (db) => {
      const current = await this.conversations.require(
        db,
        actor,
        conversationId,
      );
      const start =
        (await windowStart(db, conversationId, HISTORY_TURNS * 2)) ??
        new Date();
      return {
        names: new Pseudonymizer(current.pseudonyms),
        older: await messagesToSummarise(
          db,
          conversationId,
          start,
          current.summaryUntil,
        ),
      };
    });
    if (older.length < SUMMARY_BATCH) return;
    const transcript = older
      .map(
        (message) =>
          `${message.role === 'USER' ? 'User' : 'Assistant'}: ${names.scrub(message.content)}`,
      )
      .join('\n');
    const reply = await this.models
      .create({
        provider,
        apiKey: key.key,
        model,
        tier: 'FAST',
        maxTokens: 1024,
      })
      .invoke([
        new SystemMessage(SUMMARY_PROMPT),
        new HumanMessage(
          `Current summary:\n${turn.conversation.summary ?? '(none)'}\n\nNew messages:\n${transcript}`,
        ),
      ]);
    const summary = reply.text.trim();
    if (!summary) return;
    const usage = usageOf(provider, reply);
    await this.userDb.run(actor, async (db, scope) => {
      await saveSummary(db, conversationId, summary, older.at(-1)!.at);
      await insertUsage(db, {
        tenantId: scope.tenantId,
        userId: actor.id,
        conversationId,
        agentKind: turn.conversation.agentId,
        feature: 'SUMMARY',
        tier: 'FAST',
        provider,
        model,
        usage: {
          input: usage?.input ?? estimateTokens(transcript.length),
          cacheRead: usage?.cacheRead ?? 0,
          cacheWrite: usage?.cacheWrite ?? 0,
          output: usage?.output ?? estimateTokens(summary.length),
          reasoning: usage?.reasoning ?? 0,
        },
        estimated: !usage,
      });
    });
  }
}
