import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { failureOf } from '../adapters/ai-provider.adapter.js';
import { providerOf } from '../adapters/ai-providers.constants.js';
import type { AiRead } from '../crm-context/crm-tools.tool.js';
import { AiMemoryLearningService } from '../memory/ai-memory-learning.service.js';
import { AiMemoryService } from '../memory/ai-memory.service.js';
import { Pseudonymizer } from '../privacy/pseudonymizer.rules.js';
import { AiKeysService } from '../settings/ai-keys.service.js';
import type { ModelRef } from '../settings/ai-settings.rules.js';
import { AiSettingsService } from '../settings/ai-settings.service.js';
import { readsCrm } from '../shared/ai.access.js';
import { AiUserDb } from '../shared/ai-user-db.service.js';
import { AiBudgetService } from '../usage/ai-budget.service.js';
import { insertUsage } from '../usage/ai-usage.queries.js';
import { addUsage, NO_USAGE } from '../usage/ai-usage.rules.js';
import { AiAnswerService } from './ai-answer.service.js';
import type { AnswerOutcome } from './ai-answer.service.js';
import {
  countUnsummarised,
  insertAnswer,
  insertQuestion,
  readPreferences,
  recentMessages,
  savePseudonyms,
} from './ai-chat.queries.js';
import { AiConversationsService } from './ai-conversations.service.js';
import { HISTORY_TURNS, SUMMARY_BATCH } from './ai-prompts.rules.js';
import { parseTask, TASK_PLAN } from './ai-router.rules.js';
import type { AiTask } from './ai-router.rules.js';
import { AiSuggestionsService } from '../suggestions/ai-suggestions.service.js';
import { AiSummaryService } from './ai-summary.service.js';
import type {
  AiStreamEvent,
  ModelCall,
  PreparedTurn,
} from './ai-chat.types.js';

/** AI-35: the title is the first question, at most 80 characters. */
const TITLE_MAX = 80;

/**
 * Chapter 14: one question and its answer, from the checks that answer with an HTTP error to the
 * stream and what is saved after it. The model work itself is `AiAnswerService`.
 */
@Injectable()
export class AiTurnService {
  private readonly logger = new Logger(AiTurnService.name);

  constructor(
    private readonly userDb: AiUserDb,
    private readonly audit: AuditService,
    private readonly settings: AiSettingsService,
    private readonly keys: AiKeysService,
    private readonly budget: AiBudgetService,
    private readonly conversations: AiConversationsService,
    private readonly answers: AiAnswerService,
    private readonly suggestions: AiSuggestionsService,
    private readonly summaries: AiSummaryService,
    private readonly memory: AiMemoryService,
    private readonly learning: AiMemoryLearningService,
  ) {}

  /**
   * Section 17.13 POST /ai/conversations/{id}/messages, before the stream starts: the checks that
   * answer with an HTTP error (404, `ai_disabled`, `ai_budget_exceeded`), then the question is
   * saved.
   */
  async prepare(
    actor: Actor,
    id: string,
    text: string,
    task?: string,
  ): Promise<PreparedTurn> {
    const prepared = await this.userDb.run(actor, async (db, scope) => {
      const conversation = await this.conversations.require(
        db,
        actor,
        id,
        true,
      );
      const settings = await this.settings.chatSettings(scope, db);
      // AI-13
      if (!settings.enabled)
        throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.AiDisabled);
      if (!(await this.budget.hasBudget(scope, db)))
        throw new ApiException(
          HttpStatus.TOO_MANY_REQUESTS,
          ErrorCode.AiBudgetExceeded,
        );
      const history = await recentMessages(db, id, HISTORY_TURNS * 2);
      const unsummarised = await countUnsummarised(
        db,
        id,
        history[0]?.createdAt ?? new Date(),
        conversation.summaryUntil,
      );
      // AI-20: the user's words are stored as typed; only what leaves is pseudonymised
      await insertQuestion(db, {
        tenantId: scope.tenantId,
        conversationId: id,
        userId: actor.id,
        text,
        title: text.replace(/\s+/g, ' ').slice(0, TITLE_MAX),
      });
      const preference = await readPreferences(db, actor.id);
      const learning = preference?.memory ?? true;
      return {
        suggestions: preference?.suggestions ?? true,
        learning,
        // Decided 30/11/2026: turning learning off also stops using what was learnt
        memories: learning ? await this.memory.rows(db, actor.id) : [],
        scope,
        conversation,
        history,
        unsummarised,
        text,
        task: parseTask(task ?? ''),
        tiers: settings.tiers,
        router: settings.router,
      };
    });
    // AI-5: a lead passed to someone else since closes its conversations to this user
    await this.conversations.assertSees(
      actor,
      prepared.conversation.context,
      prepared.conversation.contextRef,
    );
    return prepared;
  }

  /**
   * The answer as server-sent events: `meta`, `delta` pieces with `tool` lines between tool
   * rounds, then `done` or `error`. The answer, its usage and AI_READ are saved even when the user
   * stops it, so history, counts and the audit trail stay true.
   */
  async *stream(
    actor: Actor,
    turn: PreparedTurn,
    signal: AbortSignal,
  ): AsyncGenerator<AiStreamEvent> {
    const names = new Pseudonymizer(turn.conversation.pseudonyms);
    const question = names.scrub(turn.text);
    const calls: ModelCall[] = [];
    let routed: Awaited<ReturnType<AiAnswerService['route']>>;
    try {
      routed = await this.answers.route(turn, question, signal, calls);
    } catch {
      return;
    }
    const plan = TASK_PLAN[routed.task];
    const { provider, model } = turn.tiers[plan.tier];
    yield {
      event: 'meta',
      data: {
        task: routed.task,
        tier: plan.tier,
        provider,
        model,
        routedBy: routed.routedBy,
        sources: [],
      },
    };
    const key = await this.keys.resolveKey(turn.scope, provider);
    if (!key) {
      yield { event: 'error', data: { error: ErrorCode.AiProviderMissing } };
      await this.record(actor, turn, names, null, routed.task, calls, []);
      return;
    }
    // Decided 30/11/2026 (Q-M7): a provider not cleared for CRM data gets neither data nor tools
    const crm = readsCrm(actor) && providerOf(provider)?.crmData === true;
    const crmTools = this.answers.crmTools(actor, names);
    const messages = await this.answers.messages(
      actor,
      turn,
      names,
      question,
      crm,
      crmTools,
    );
    const outcome = yield* this.answers.answer(
      {
        provider,
        model,
        tier: plan.tier,
        apiKey: key.key,
        tools: crm && plan.tools ? crmTools.tools() : [],
      },
      messages,
      signal,
      calls,
    );
    const messageId = await this.record(
      actor,
      turn,
      names,
      outcome.answer || null,
      routed.task,
      calls,
      crmTools.reads,
      { provider, model },
    );
    if (outcome.answer) yield this.done(messageId, names, calls);
    if (outcome.failure)
      yield { event: 'error', data: { error: outcome.failure } };
    yield* this.afterAnswer(
      actor,
      turn,
      question,
      routed.task,
      crm,
      signal,
      outcome,
    );
  }

  private done(
    messageId: string | null,
    names: Pseudonymizer,
    calls: ModelCall[],
  ): AiStreamEvent {
    const total = calls
      .filter((item) => item.feature === 'CHAT')
      .reduce((sum, item) => addUsage(sum, item.usage), NO_USAGE);
    return {
      event: 'done',
      data: {
        id: messageId,
        names: names.names,
        usage: {
          inputTokens: total.input,
          outputTokens: total.output,
          estimated: calls.some((item) => item.estimated),
        },
      },
    };
  }

  /** After a good answer: next-question suggestions, learning, and the running summary. */
  private async *afterAnswer(
    actor: Actor,
    turn: PreparedTurn,
    question: string,
    task: AiTask,
    crm: boolean,
    signal: AbortSignal,
    outcome: AnswerOutcome,
  ): AsyncGenerator<AiStreamEvent> {
    const { answer, failure } = outcome;
    // The answer may hold CRM facts: a fast model not cleared for CRM data does not see it
    const fastCleared = providerOf(turn.tiers.FAST.provider)?.crmData === true;
    if (
      answer &&
      !failure &&
      !signal.aborted &&
      turn.suggestions &&
      task !== 'CHAT' &&
      (fastCleared || !crm)
    ) {
      const items = await this.suggestions
        .suggest(actor, turn, question, answer)
        .catch((error: unknown) => {
          this.logger.warn(`AI suggestions failed: ${failureOf(error).code}`);
          return [];
        });
      if (items.length > 0) yield { event: 'suggestions', data: { items } };
    }
    // Slice 7e: the user is back, so learn from their conversations that went quiet
    if (answer && !failure && turn.learning)
      await this.learning
        .learn(actor, turn.tiers.FAST, turn.conversation.id)
        .catch((error: unknown) => {
          this.logger.warn(`AI memory failed: ${failureOf(error).code}`);
        });
    if (answer && !failure && turn.unsummarised + 2 >= SUMMARY_BATCH)
      await this.summaries.summarise(actor, turn).catch((error: unknown) => {
        this.logger.warn(`AI summary failed: ${failureOf(error).code}`);
      });
  }

  /**
   * Rule 4 and AI-6, AI-35, AI-38 in one transaction: the answer, a usage row per model call,
   * AI_READ for what the tools read, and the conversation's tokens.
   */
  private record(
    actor: Actor,
    turn: PreparedTurn,
    names: Pseudonymizer,
    answer: string | null,
    task: AiTask,
    calls: ModelCall[],
    reads: AiRead[],
    answeredBy?: ModelRef,
  ): Promise<string | null> {
    if (!answer && calls.length === 0 && reads.length === 0)
      return Promise.resolve(null);
    const conversationId = turn.conversation.id;
    return this.userDb.run(actor, async (db, scope) => {
      const messageId =
        answer && answeredBy
          ? await insertAnswer(db, {
              tenantId: scope.tenantId,
              conversationId,
              userId: actor.id,
              content: answer,
              task,
              provider: answeredBy.provider,
              model: answeredBy.model,
            })
          : null;
      for (const call of calls)
        await insertUsage(db, {
          tenantId: scope.tenantId,
          userId: actor.id,
          conversationId,
          messageId: call.feature === 'CHAT' ? messageId : null,
          agentKind: turn.conversation.agentId,
          feature: call.feature,
          task,
          tier: call.tier,
          provider: call.provider,
          model: call.model,
          usage: call.usage,
          estimated: call.estimated,
        });
      // AI-6: never the content, only what was read and for which conversation
      for (const read of reads)
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.AiRead,
            entity: read.entity,
            ...(read.id ? { entityId: read.id } : {}),
            meta: {
              conversationId,
              agent: turn.conversation.agentId,
              ...read.meta,
            },
          },
          db,
        );
      await savePseudonyms(db, conversationId, names.map);
      return messageId;
    });
  }
}
