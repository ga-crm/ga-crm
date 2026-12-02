import { Injectable } from '@nestjs/common';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import type { Actor } from '../../../common/rbac.js';
import { AiModelFactory } from '../adapters/ai-chat-model.adapter.js';
import { AiKeysService } from '../settings/ai-keys.service.js';
import { AiUserDb } from '../shared/ai-user-db.service.js';
import { insertUsage } from '../usage/ai-usage.queries.js';
import { estimateTokens, usageOf } from '../usage/ai-usage.rules.js';
import {
  MAX_SUGGESTIONS,
  parseSuggestions,
  SUGGESTIONS_PROMPT,
} from './ai-suggestions.rules.js';
import type { Suggestion } from './ai-suggestions.rules.js';
import type { PreparedTurn } from '../chat/ai-chat.types.js';

/**
 * Decided 30/11/2026: up to 3 next questions on the fast model, from the last question and
 * answer only, both pseudonymised (AI-19). Its usage gets its own row.
 */
@Injectable()
export class AiSuggestionsService {
  constructor(
    private readonly userDb: AiUserDb,
    private readonly keys: AiKeysService,
    private readonly models: AiModelFactory,
  ) {}

  async suggest(
    actor: Actor,
    turn: PreparedTurn,
    question: string,
    answer: string,
  ): Promise<Suggestion[]> {
    const { provider, model } = turn.tiers.FAST;
    const key = await this.keys.resolveKey(turn.scope, provider);
    if (!key) return [];
    const reply = await this.models
      .create({
        provider,
        apiKey: key.key,
        model,
        tier: 'FAST',
        maxTokens: 600,
      })
      .invoke([
        new SystemMessage(SUGGESTIONS_PROMPT),
        new HumanMessage(
          `Question:\n${question}\n\nAnswer:\n${answer.slice(0, 4000)}`,
        ),
      ]);
    const usage = usageOf(provider, reply);
    await this.userDb.run(actor, (db, scope) =>
      insertUsage(db, {
        tenantId: scope.tenantId,
        userId: actor.id,
        conversationId: turn.conversation.id,
        agentKind: turn.conversation.agentId,
        feature: 'SUGGESTIONS',
        tier: 'FAST',
        provider,
        model,
        usage: {
          input:
            usage?.input ??
            estimateTokens(
              SUGGESTIONS_PROMPT.length + question.length + answer.length,
            ),
          cacheRead: usage?.cacheRead ?? 0,
          cacheWrite: usage?.cacheWrite ?? 0,
          output: usage?.output ?? estimateTokens(reply.text.length),
          reasoning: usage?.reasoning ?? 0,
        },
        estimated: !usage,
      }),
    );
    return parseSuggestions(reply.text, question).slice(0, MAX_SUGGESTIONS);
  }
}
