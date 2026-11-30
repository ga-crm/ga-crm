import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages';
import type { AIMessageChunk, BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { concat } from '@langchain/core/utils/stream';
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
import { ClientsService } from '../clients/clients.service.js';
import { LeadsService } from '../leads/leads.service.js';
import { WorkService } from '../work/work.service.js';
import { AiModelFactory } from './ai-chat-models.js';
import { AiDb } from './ai-db.js';
import { memoryPrompt } from './ai-memory.js';
import type { Memory } from './ai-memory.js';
import { AiMemoryService } from './ai-memory.service.js';
import { CrmTools, readsCrm } from './ai-crm-tools.js';
import type { AiRead } from './ai-crm-tools.js';
import { failureOf } from './ai-provider.client.js';
import { providerOf } from './ai-providers.js';
import type { AiTier } from './ai-providers.js';
import { Pseudonymizer } from './ai-pseudonymizer.js';
import type { PseudonymMap } from './ai-pseudonymizer.js';
import { systemPrompt } from './ai-prompts.js';
import {
  parseTask,
  ROUTER_PROMPT,
  TASK_PLAN,
  taskByRules,
} from './ai-router.js';
import type { AiTask } from './ai-router.js';
import { AiSettingsService } from './ai-settings.service.js';
import {
  MAX_SUGGESTIONS,
  parseSuggestions,
  SUGGESTIONS_PROMPT,
} from './ai-suggestions.js';
import type { ModelRef } from './ai-settings.service.js';
import { addUsage, NO_USAGE, StreamUsage, usageOf } from './ai-usage.js';
import type { AiUsage } from './ai-usage.js';
import { AI_AGENT_KINDS, AI_CONTEXTS, RECORD_CONTEXTS } from './ai.dto.js';
import type {
  AiFeedbackDto,
  AiPreferencesDto,
  CreateAiConversationDto,
} from './ai.dto.js';

/** AI-35: the title is the first question, at most 80 characters. */
const TITLE_MAX = 80;
/** Turns sent as they are; older ones reach the model through the summary. */
const HISTORY_TURNS = 10;
/** Older messages waiting before the summary is brought up to date. */
const SUMMARY_BATCH = 10;
/** Room for the answer and, on models that think, their thinking. */
const MAX_OUTPUT_TOKENS = 8192;
/** Section 17.13: "Trò chuyện trước" lists the 30 newest. */
const LIST_LIMIT = 30;
/** AI-23: at most 4 rounds of tool calls; the round after them must answer. */
const MAX_TOOL_ROUNDS = 4;

export interface AiStreamEvent {
  event: 'meta' | 'delta' | 'tool' | 'done' | 'suggestions' | 'error';
  data: Record<string, unknown>;
}

export interface ConversationRow {
  id: string;
  agentId: string;
  context: string;
  contextRef: string | null;
  title: string;
  pseudonyms: PseudonymMap;
  summary: string | null;
  /** As text, to the microsecond: a JS Date would cut it to the millisecond and re-read a message. */
  summaryUntil: string | null;
  updatedAt: Date;
}

export interface MessageRow {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  task: string | null;
  provider: string | null;
  model: string | null;
  /** Slice 7b-4: the user's 👍 / 👎 */
  feedback: 'UP' | 'DOWN' | null;
  feedbackReason: string | null;
  createdAt: Date;
}

/** A question saved and checked, ready to stream its answer. */
export interface PreparedTurn {
  scope: Scope;
  conversation: ConversationRow;
  history: MessageRow[];
  /** Older messages the summary does not cover yet. */
  unsummarised: number;
  text: string;
  /** AI-10: a quick question names its task and skips the router. */
  task: AiTask | null;
  tiers: Record<AiTier, ModelRef>;
  router: ModelRef;
  /** Decided 30/11/2026: next-question suggestions, unless the user turned them off. */
  suggestions: boolean;
  /** Slice 7e: whether the assistant learns from this user, and what it remembers. */
  learning: boolean;
  memories: Pick<Memory, 'kind' | 'content'>[];
}

/** One model call, for its usage row (AI-38). */
interface ModelCall {
  feature: 'CHAT' | 'ROUTER' | 'SUMMARY' | 'SUGGESTIONS';
  tier: AiTier;
  provider: string;
  model: string;
  usage: AiUsage;
  estimated: boolean;
}

/** No counts from the provider (a stopped stream): about 3 characters a token for Vietnamese. */
const estimate = (chars: number) => Math.ceil(chars / 3);
const textLength = (messages: BaseMessage[]) =>
  messages.reduce((sum, message) => sum + message.text.length, 0);

const CONVERSATION_COLUMNS = `id, agent_kind AS "agentId", context, context_ref AS "contextRef",
  title, pseudonyms, summary, summary_until::text AS "summaryUntil", updated_at AS "updatedAt"`;
const MESSAGE_COLUMNS = `id, role, content, task, provider, model, feedback,
  feedback_reason AS "feedbackReason", created_at AS "createdAt"`;

/** AI-4: what the assistant is told about the screen, after the role paragraph. */
function contextPrompt(
  context: string,
  token: string | null,
  data: string | null,
  crm: boolean,
): string {
  if (!crm)
    return 'You have no CRM data in this conversation. Do not guess any lead, client or figure.';
  if (context === 'LEAD' && token)
    return `The user is looking at lead ${token}. Its CRM data, read now:\n${data}`;
  if (context === 'CLIENT' && token)
    return `The user is looking at client ${token}. Its CRM data, read now:\n${data}`;
  if (context === 'LEAD_LIST')
    return 'The user is on their lead list. Use list_leads and get_lead to read it.';
  if (context === 'CLIENT_LIST')
    return 'The user is on their client list. Use list_clients and get_client to read it.';
  return "Use my_day for the user's day, and the other tools for leads and clients.";
}

/**
 * Chapter 14: the assistant's conversations. Every query runs as the conversation's owner: the
 * transaction pins the user for the RESTRICTIVE policy on `app_user()`, so nobody else, the GA
 * director included, reaches a conversation or its messages (AI-7).
 */
@Injectable()
export class AiChatService {
  private readonly logger = new Logger(AiChatService.name);

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly settings: AiSettingsService,
    private readonly models: AiModelFactory,
    private readonly leads: LeadsService,
    private readonly clients: ClientsService,
    private readonly work: WorkService,
    private readonly aiDb: AiDb,
    private readonly memory: AiMemoryService,
  ) {}

  private scopeOf(actor: Actor): Scope {
    if (!actor.tenantId) throw forbidden();
    return { tenantId: actor.tenantId };
  }

  /** AI-7: a transaction pinned to the GA and to the user. */
  private own<T>(
    actor: Actor,
    work: (db: EntityManager, scope: Scope) => Promise<T>,
  ): Promise<T> {
    const scope = this.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      await db.query(`SELECT set_config('app.user_id', $1, true)`, [actor.id]);
      return work(db, scope);
    });
  }

  private async conversation(
    db: EntityManager,
    actor: Actor,
    id: string,
    lock = false,
  ): Promise<ConversationRow> {
    if (!isId(id)) throw notFound();
    const [row] = await rowsOf<ConversationRow>(
      db,
      `SELECT ${CONVERSATION_COLUMNS} FROM ai_conversations
        WHERE id = $1 AND user_id = $2 ${lock ? 'FOR UPDATE' : ''}`,
      [id, actor.id],
    );
    if (!row) throw notFound();
    return row;
  }

  /** AI-5: a lead or client screen opens only on a record the user sees; 404 otherwise. */
  private async assertSees(
    actor: Actor,
    context: string,
    ref: string | null,
  ): Promise<void> {
    if (!RECORD_CONTEXTS.includes(context)) return;
    if (!ref) throw notFound();
    if (context === 'LEAD') {
      await this.leads.assertVisible(actor, ref);
      return;
    }
    if (!(await this.clients.visibleTo(actor, ref))) throw notFound();
  }

  /** Section 17.13 GET /ai/agents: the assistants this user can open. */
  async agents(actor: Actor) {
    const scope = this.scopeOf(actor);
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
    return this.own(actor, async (db) => ({
      items: await rowsOf<Omit<ConversationRow, 'pseudonyms' | 'summary'>>(
        db,
        `SELECT id, agent_kind AS "agentId", context, context_ref AS "contextRef", title,
                updated_at AS "updatedAt"
           FROM ai_conversations
          WHERE user_id = $1 AND context = $2 AND context_ref IS NOT DISTINCT FROM $3
          ORDER BY updated_at DESC LIMIT ${LIST_LIMIT}`,
        [actor.id, context, ref ?? null],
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
    return this.own(actor, async (db, scope) => {
      const [row] = await rowsOf<{ id: string }>(
        db,
        `INSERT INTO ai_conversations (tenant_id, user_id, agent_kind, context, context_ref, title)
         VALUES ($1, $2, $3, $4, $5, '') RETURNING id`,
        [scope.tenantId, actor.id, dto.agentId, dto.context, ref],
      );
      // Rule 4: no question or answer text in the audit trail
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'ai_conversation',
          entityId: row.id,
          meta: { agent: dto.agentId, context: dto.context },
        },
        db,
      );
      return { id: row.id };
    });
  }

  /** Section 17.13 GET /ai/conversations/{id}, with AI-20's token -> name map. */
  get(actor: Actor, id: string) {
    return this.own(actor, async (db) => {
      const { pseudonyms, summary, summaryUntil, ...conversation } =
        await this.conversation(db, actor, id);
      void summary;
      void summaryUntil;
      const messages = await rowsOf<MessageRow>(
        db,
        `SELECT ${MESSAGE_COLUMNS} FROM ai_messages
          WHERE conversation_id = $1 ORDER BY created_at, id`,
        [id],
      );
      return {
        conversation,
        names: new Pseudonymizer(pseudonyms).names,
        messages,
      };
    });
  }

  /** Section 17.13 DELETE /ai/conversations/{id}. AI-36: the usage rows keep the counts. */
  remove(actor: Actor, id: string) {
    return this.own(actor, async (db, scope) => {
      await this.conversation(db, actor, id, true);
      await db.query(`DELETE FROM ai_conversations WHERE id = $1`, [id]);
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
    return this.own(actor, async (db, scope) => {
      const deleted = await rowsOf<{ id: string }>(
        db,
        `DELETE FROM ai_conversations WHERE user_id = $1 RETURNING id`,
        [actor.id],
      );
      if (deleted.length > 0)
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Delete,
            entity: 'ai_conversation',
            meta: { all: true, count: deleted.length },
          },
          db,
        );
      return { deleted: deleted.length };
    });
  }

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
    const prepared = await this.own(actor, async (db, scope) => {
      const conversation = await this.conversation(db, actor, id, true);
      const settings = await this.settings.chatSettings(scope, db);
      // AI-13
      if (!settings.enabled)
        throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.AiDisabled);
      if (!(await this.settings.hasBudget(scope, db)))
        throw new ApiException(
          HttpStatus.TOO_MANY_REQUESTS,
          ErrorCode.AiBudgetExceeded,
        );
      const history = (
        await rowsOf<MessageRow>(
          db,
          `SELECT ${MESSAGE_COLUMNS} FROM ai_messages WHERE conversation_id = $1
            ORDER BY created_at DESC, id DESC LIMIT ${HISTORY_TURNS * 2}`,
          [id],
        )
      ).reverse();
      const [{ n }] = await rowsOf<{ n: number }>(
        db,
        `SELECT count(*)::int AS n FROM ai_messages
          WHERE conversation_id = $1 AND created_at < $2
            AND created_at > coalesce($3, '-infinity'::timestamptz)`,
        [id, history[0]?.createdAt ?? new Date(), conversation.summaryUntil],
      );
      // AI-20: the user's words are stored as typed; only what leaves is pseudonymised
      await db.query(
        `INSERT INTO ai_messages (tenant_id, conversation_id, user_id, role, content)
         VALUES ($1, $2, $3, 'USER', $4)`,
        [scope.tenantId, id, actor.id, text],
      );
      await db.query(
        `UPDATE ai_conversations
            SET title = CASE WHEN title = '' THEN $2 ELSE title END
          WHERE id = $1`,
        [id, text.replace(/\s+/g, ' ').slice(0, TITLE_MAX)],
      );
      const known = parseTask(task ?? '');
      const [preference] = await rowsOf<{
        suggestions: boolean;
        memory: boolean;
      }>(
        db,
        `SELECT suggestions, memory FROM ai_preferences WHERE user_id = $1`,
        [actor.id],
      );
      const learning = preference?.memory ?? true;
      return {
        suggestions: preference?.suggestions ?? true,
        learning,
        // Decided 30/11/2026: turning learning off also stops using what was learnt
        memories: learning ? await this.memory.rows(db, actor.id) : [],
        scope,
        conversation,
        history,
        unsummarised: n,
        text,
        task: known,
        tiers: settings.tiers,
        router: settings.router,
      };
    });
    // AI-5: a lead passed to someone else since closes its conversations to this user
    await this.assertSees(
      actor,
      prepared.conversation.context,
      prepared.conversation.contextRef,
    );
    return prepared;
  }

  /**
   * AI-10: the task of a question, from the GA's router model; keyword rules when the router has
   * no key, fails or answers outside the list.
   */
  private async route(
    turn: PreparedTurn,
    question: string,
    signal: AbortSignal,
    calls: ModelCall[],
  ): Promise<{ task: AiTask; routedBy: 'BUTTON' | 'ROUTER' | 'RULES' }> {
    if (turn.task) return { task: turn.task, routedBy: 'BUTTON' };
    const { provider, model } = turn.router;
    const key = await this.settings.resolveKey(turn.scope, provider);
    if (key)
      try {
        const reply = await this.models
          .create({
            provider,
            apiKey: key.key,
            model,
            tier: 'FAST',
            maxTokens: 64,
          })
          .invoke(
            [new SystemMessage(ROUTER_PROMPT), new HumanMessage(question)],
            { signal },
          );
        const usage = usageOf(provider, reply);
        calls.push({
          feature: 'ROUTER',
          tier: 'FAST',
          provider,
          model,
          usage: usage ?? {
            ...NO_USAGE,
            input: estimate(ROUTER_PROMPT.length + question.length),
            output: estimate(reply.text.length),
          },
          estimated: !usage,
        });
        const task = parseTask(reply.text);
        if (task) return { task, routedBy: 'ROUTER' };
      } catch (error) {
        if (signal.aborted) throw error;
        this.logger.warn(`AI router failed: ${failureOf(error).code}`);
      }
    return { task: taskByRules(question), routedBy: 'RULES' };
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
    let routed: Awaited<ReturnType<AiChatService['route']>>;
    try {
      routed = await this.route(turn, question, signal, calls);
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
    const key = await this.settings.resolveKey(turn.scope, provider);
    if (!key) {
      yield { event: 'error', data: { error: ErrorCode.AiProviderMissing } };
      await this.record(actor, turn, names, null, routed.task, calls, []);
      return;
    }

    // Decided 30/11/2026 (Q-M7): a provider not cleared for CRM data gets neither data nor tools
    const crm = readsCrm(actor) && providerOf(provider)?.crmData === true;
    const crmTools = new CrmTools(actor, names, {
      leads: this.leads,
      clients: this.clients,
      work: this.work,
      gate: {
        leads: (ids) => this.aiDb.leads(actor, ids),
        clients: (ids) => this.aiDb.clients(actor, ids),
      },
    });
    const { context, contextRef } = turn.conversation;
    let screenToken: string | null = null;
    let screenData: string | null = null;
    if (crm && contextRef && context === 'LEAD') {
      screenData = await crmTools.leadData(contextRef);
      screenToken =
        Object.entries(names.map).find(
          ([, entry]) => entry.type === 'L' && entry.ref === contextRef,
        )?.[0] ?? null;
    }
    if (crm && contextRef && context === 'CLIENT') {
      screenData = await crmTools.clientData(contextRef);
      screenToken =
        Object.entries(names.map).find(
          ([, entry]) => entry.type === 'K' && entry.ref === contextRef,
        )?.[0] ?? null;
    }

    const head = [
      systemPrompt(actor, new Date()),
      memoryPrompt(turn.memories),
      contextPrompt(
        context,
        screenToken ? `[${screenToken}]` : null,
        screenData,
        crm,
      ),
      turn.conversation.summary
        ? `Summary of the earlier part of this conversation:\n${turn.conversation.summary}`
        : null,
    ]
      .filter(Boolean)
      .join('\n\n');
    const messages: BaseMessage[] = [
      new SystemMessage(head),
      ...turn.history.map((message) =>
        message.role === 'USER'
          ? new HumanMessage(names.scrub(message.content))
          : new AIMessage(message.content),
      ),
      new HumanMessage(question),
    ];

    const tools: StructuredToolInterface[] =
      crm && plan.tools ? crmTools.tools() : [];
    const byName = new Map(tools.map((item) => [item.name, item]));
    const chat = this.models.create({
      provider,
      apiKey: key.key,
      model,
      tier: plan.tier,
      maxTokens: MAX_OUTPUT_TOKENS,
    });
    const withTools =
      tools.length > 0 && chat.bindTools ? chat.bindTools(tools) : null;
    // Claude refuses a history holding tool calls unless the request names tools, so its last
    // round keeps them with `tool_choice: none`
    const lastRound =
      withTools && providerOf(provider)?.integration === 'anthropic'
        ? chat.bindTools!(tools, { tool_choice: 'none' })
        : chat;

    let answer = '';
    let failure: string | null = null;
    try {
      for (let round = 0; ; round++) {
        // AI-23: the last round has no tools, so the model must answer
        const runnable =
          withTools && round < MAX_TOOL_ROUNDS ? withTools : lastRound;
        const usage = new StreamUsage(provider);
        let full: AIMessageChunk | undefined;
        for await (const chunk of await runnable.stream(messages, {
          signal,
        })) {
          usage.observe(chunk);
          full = full ? concat(full, chunk) : chunk;
          const piece = chunk.text;
          if (piece) {
            answer += piece;
            yield { event: 'delta', data: { text: piece } };
          }
        }
        calls.push({
          feature: 'CHAT',
          tier: plan.tier,
          provider,
          model,
          usage: usage.usage ?? {
            ...NO_USAGE,
            input: estimate(textLength(messages)),
            output: estimate(full?.text.length ?? 0),
          },
          estimated: !usage.usage,
        });
        // Claude may decline a request (stop reason `refusal`) with no text; it reads as a
        // provider failure rather than an empty answer
        if (!answer && full?.response_metadata?.stop_reason === 'refusal') {
          failure = 'ai_provider_error';
          break;
        }
        const toolCalls =
          runnable === withTools ? (full?.tool_calls ?? []) : [];
        if (!full || toolCalls.length === 0) break;
        messages.push(full);
        for (const call of toolCalls) {
          yield { event: 'tool', data: { name: call.name } };
          const found = byName.get(call.name);
          let content: string;
          try {
            content = found
              ? String(await found.invoke(call.args))
              : `Unknown tool ${call.name}.`;
          } catch (error) {
            // AI-24: a bad input goes back to the model as an error, not to the user
            content = `Invalid input: ${error instanceof Error ? error.message.slice(0, 300) : 'rejected'}`;
          }
          messages.push(
            new ToolMessage({ content, tool_call_id: call.id ?? call.name }),
          );
        }
      }
    } catch (error) {
      if (!signal.aborted) {
        failure = failureOf(error).code;
        this.logger.warn(`AI provider ${provider} failed: ${failure}`);
      }
    }

    const messageId = await this.record(
      actor,
      turn,
      names,
      answer || null,
      routed.task,
      calls,
      crmTools.reads,
      { provider, model },
    );
    if (answer) {
      const total = calls
        .filter((item) => item.feature === 'CHAT')
        .reduce((sum, item) => addUsage(sum, item.usage), NO_USAGE);
      yield {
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
    if (failure) yield { event: 'error', data: { error: failure } };
    // The answer may hold CRM facts: a fast model not cleared for CRM data does not see it
    const fastCleared = providerOf(turn.tiers.FAST.provider)?.crmData === true;
    if (
      answer &&
      !failure &&
      !signal.aborted &&
      turn.suggestions &&
      routed.task !== 'CHAT' &&
      (fastCleared || !crm)
    ) {
      const items = await this.suggest(actor, turn, question, answer).catch(
        (error: unknown) => {
          this.logger.warn(`AI suggestions failed: ${failureOf(error).code}`);
          return [];
        },
      );
      if (items.length > 0) yield { event: 'suggestions', data: { items } };
    }
    // Slice 7e: the user is back, so learn from their conversations that went quiet
    if (answer && !failure && turn.learning)
      await this.memory
        .learn(actor, turn.tiers.FAST, turn.conversation.id)
        .catch((error: unknown) => {
          this.logger.warn(`AI memory failed: ${failureOf(error).code}`);
        });
    if (answer && !failure && turn.unsummarised + 2 >= SUMMARY_BATCH)
      await this.summarise(actor, turn).catch((error: unknown) => {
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
    return this.own(actor, async (db, scope) => {
      let messageId: string | null = null;
      if (answer && answeredBy) {
        const [saved] = await rowsOf<{ id: string }>(
          db,
          `INSERT INTO ai_messages
             (tenant_id, conversation_id, user_id, role, content, task, provider, model)
           VALUES ($1, $2, $3, 'ASSISTANT', $4, $5, $6, $7) RETURNING id`,
          [
            scope.tenantId,
            conversationId,
            actor.id,
            answer,
            task,
            answeredBy.provider,
            answeredBy.model,
          ],
        );
        messageId = saved.id;
      }
      for (const call of calls)
        await db.query(
          `INSERT INTO ai_usage
             (tenant_id, user_id, conversation_id, message_id, agent_kind, feature, task, tier,
              provider, model, input_tokens, cache_read_tokens, cache_write_tokens,
              output_tokens, reasoning_tokens, estimated)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
          [
            scope.tenantId,
            actor.id,
            conversationId,
            call.feature === 'CHAT' ? messageId : null,
            turn.conversation.agentId,
            call.feature,
            task,
            call.tier,
            call.provider,
            call.model,
            call.usage.input,
            call.usage.cacheRead,
            call.usage.cacheWrite,
            call.usage.output,
            call.usage.reasoning,
            call.estimated,
          ],
        );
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
      await db.query(
        `UPDATE ai_conversations SET pseudonyms = $2, updated_at = now() WHERE id = $1`,
        [conversationId, JSON.stringify(names.map)],
      );
      return messageId;
    });
  }

  /**
   * Decided 30/11/2026: up to 3 next questions on the fast model, from the last question and
   * answer only, both pseudonymised (AI-19). Its usage gets its own row.
   */
  private async suggest(
    actor: Actor,
    turn: PreparedTurn,
    question: string,
    answer: string,
  ) {
    const { provider, model } = turn.tiers.FAST;
    const key = await this.settings.resolveKey(turn.scope, provider);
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
    await this.own(actor, async (db, scope) => {
      await db.query(
        `INSERT INTO ai_usage
           (tenant_id, user_id, conversation_id, agent_kind, feature, tier, provider, model,
            input_tokens, cache_read_tokens, cache_write_tokens, output_tokens,
            reasoning_tokens, estimated)
         VALUES ($1, $2, $3, $4, 'SUGGESTIONS', 'FAST', $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          scope.tenantId,
          actor.id,
          turn.conversation.id,
          turn.conversation.agentId,
          provider,
          model,
          usage?.input ??
            estimate(
              SUGGESTIONS_PROMPT.length + question.length + answer.length,
            ),
          usage?.cacheRead ?? 0,
          usage?.cacheWrite ?? 0,
          usage?.output ?? estimate(reply.text.length),
          usage?.reasoning ?? 0,
          !usage,
        ],
      );
    });
    return parseSuggestions(reply.text, question).slice(0, MAX_SUGGESTIONS);
  }

  /** Decided 30/11/2026: the user's own assistant preferences. */
  preferences(actor: Actor) {
    return this.own(actor, async (db) => {
      const [row] = await rowsOf<{ suggestions: boolean; memory: boolean }>(
        db,
        `SELECT suggestions, memory FROM ai_preferences WHERE user_id = $1`,
        [actor.id],
      );
      return {
        suggestions: row?.suggestions ?? true,
        memory: row?.memory ?? true,
      };
    });
  }

  setPreferences(actor: Actor, dto: AiPreferencesDto) {
    return this.own(actor, async (db, scope) => {
      await db.query(
        `INSERT INTO ai_preferences (tenant_id, user_id, suggestions, memory)
         VALUES ($1, $2, coalesce($3, true), coalesce($4, true))
         ON CONFLICT (tenant_id, user_id) DO UPDATE
           SET suggestions = coalesce($3, ai_preferences.suggestions),
               memory = coalesce($4, ai_preferences.memory)`,
        [scope.tenantId, actor.id, dto.suggestions ?? null, dto.memory ?? null],
      );
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'ai_preferences',
          meta: { suggestions: dto.suggestions, memory: dto.memory },
        },
        db,
      );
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
    return this.own(actor, async (db, scope) => {
      await this.conversation(db, actor, conversationId);
      const value = dto.value ?? null;
      const updated = await rowsOf<{ id: string }>(
        db,
        `UPDATE ai_messages
            SET feedback = $3, feedback_reason = $4,
                feedback_at = CASE WHEN $3::text IS NULL THEN NULL ELSE now() END
          WHERE id = $1 AND conversation_id = $2 AND role = 'ASSISTANT'
          RETURNING id`,
        [
          messageId,
          conversationId,
          value,
          value === 'DOWN' ? (dto.reason ?? null) : null,
        ],
      );
      if (updated.length === 0) throw notFound();
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'ai_message',
          entityId: messageId,
          meta: {
            feedback: value,
            reason: value === 'DOWN' ? (dto.reason ?? null) : null,
          },
        },
        db,
      );
    });
  }

  /**
   * Brings the running summary up to date with the messages that fell out of the window, on the
   * fast model. Everything it reads and writes is pseudonymised (AI-19).
   */
  private async summarise(actor: Actor, turn: PreparedTurn): Promise<void> {
    const { provider, model } = turn.tiers.FAST;
    const key = await this.settings.resolveKey(turn.scope, provider);
    if (!key) return;
    const conversationId = turn.conversation.id;
    const { older, names } = await this.own(actor, async (db) => {
      const current = await this.conversation(db, actor, conversationId);
      const window = await rowsOf<{ createdAt: Date }>(
        db,
        `SELECT created_at AS "createdAt" FROM ai_messages WHERE conversation_id = $1
          ORDER BY created_at DESC, id DESC LIMIT ${HISTORY_TURNS * 2}`,
        [conversationId],
      );
      const start = window.at(-1)?.createdAt ?? new Date();
      return {
        names: new Pseudonymizer(current.pseudonyms),
        older: await rowsOf<MessageRow & { at: string }>(
          db,
          `SELECT ${MESSAGE_COLUMNS}, created_at::text AS at FROM ai_messages
            WHERE conversation_id = $1 AND created_at < $2
              AND created_at > coalesce($3, '-infinity'::timestamptz)
            ORDER BY created_at, id`,
          [conversationId, start, current.summaryUntil],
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
        new SystemMessage(
          'Update the running summary of a conversation between a Vietnamese insurance agent and their CRM assistant. Keep the facts, decisions and open questions that later answers may need, in Vietnamese, at most 200 words. Keep tokens such as [L1] exactly as written. Reply with the summary only.',
        ),
        new HumanMessage(
          `Current summary:\n${turn.conversation.summary ?? '(none)'}\n\nNew messages:\n${transcript}`,
        ),
      ]);
    const summary = reply.text.trim();
    if (!summary) return;
    const usage = usageOf(provider, reply);
    await this.own(actor, async (db, scope) => {
      await db.query(
        `UPDATE ai_conversations SET summary = $2, summary_until = $3 WHERE id = $1`,
        [conversationId, summary, older.at(-1)!.at],
      );
      await db.query(
        `INSERT INTO ai_usage
           (tenant_id, user_id, conversation_id, agent_kind, feature, tier, provider, model,
            input_tokens, cache_read_tokens, cache_write_tokens, output_tokens,
            reasoning_tokens, estimated)
         VALUES ($1, $2, $3, $4, 'SUMMARY', 'FAST', $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          scope.tenantId,
          actor.id,
          conversationId,
          turn.conversation.agentId,
          provider,
          model,
          usage?.input ?? estimate(transcript.length),
          usage?.cacheRead ?? 0,
          usage?.cacheWrite ?? 0,
          usage?.output ?? estimate(summary.length),
          usage?.reasoning ?? 0,
          !usage,
        ],
      );
    });
  }
}
