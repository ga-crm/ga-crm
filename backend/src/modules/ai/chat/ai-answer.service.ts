import { Injectable, Logger } from '@nestjs/common';
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages';
import type { AIMessageChunk, BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { concat } from '@langchain/core/utils/stream';
import type { Actor } from '../../../common/rbac.js';
import {
  ClientDetailService,
  ClientListService,
} from '../../clients/clients.api.js';
import { LeadDetailService, LeadListService } from '../../leads/leads.api.js';
import { TodayService } from '../../work/work.api.js';
import { AiModelFactory } from '../adapters/ai-chat-model.adapter.js';
import { failureOf } from '../adapters/ai-provider.adapter.js';
import { providerOf } from '../adapters/ai-providers.constants.js';
import type { AiTier } from '../adapters/ai-providers.constants.js';
import { AiDb } from '../crm-context/ai-db.service.js';
import { CrmTools } from '../crm-context/crm-tools.tool.js';
import { memoryPrompt } from '../memory/ai-memory.rules.js';
import type { Pseudonymizer } from '../privacy/pseudonymizer.rules.js';
import { AiKeysService } from '../settings/ai-keys.service.js';
import {
  estimateTokens,
  NO_USAGE,
  StreamUsage,
  usageOf,
} from '../usage/ai-usage.rules.js';
import { contextPrompt, systemPrompt } from './ai-prompts.rules.js';
import { parseTask, ROUTER_PROMPT, taskByRules } from './ai-router.rules.js';
import type { AiTask } from './ai-router.rules.js';
import type {
  AiStreamEvent,
  ModelCall,
  PreparedTurn,
} from './ai-chat.types.js';

/** Room for the answer and, on models that think, their thinking. */
const MAX_OUTPUT_TOKENS = 8192;
/** AI-23: at most 4 rounds of tool calls; the round after them must answer. */
const MAX_TOOL_ROUNDS = 4;

const textLength = (messages: BaseMessage[]) =>
  messages.reduce((sum, message) => sum + message.text.length, 0);

/** How an answer is produced: which model, with which key and tools. */
export interface AnswerSetup {
  provider: string;
  model: string;
  tier: AiTier;
  apiKey: string;
  tools: StructuredToolInterface[];
}

/** What came of an answer: its text, and the error that cut it short, if any. */
export interface AnswerOutcome {
  answer: string;
  failure: string | null;
}

/**
 * AI-9 to AI-12, AI-23: the parts of one answer that talk to the model. The question is routed to
 * a task, the prompt is built from fixed rules, memory, the screen's CRM data and the
 * conversation, and the model answers, calling the CRM tools for up to four rounds.
 */
@Injectable()
export class AiAnswerService {
  private readonly logger = new Logger(AiAnswerService.name);

  constructor(
    private readonly keys: AiKeysService,
    private readonly models: AiModelFactory,
    private readonly leadDetails: LeadDetailService,
    private readonly leadList: LeadListService,
    private readonly clientDetails: ClientDetailService,
    private readonly clientList: ClientListService,
    private readonly work: TodayService,
    private readonly aiDb: AiDb,
  ) {}

  /**
   * AI-10: the task of a question, from the GA's router model; keyword rules when the router has
   * no key, fails or answers outside the list.
   */
  async route(
    turn: PreparedTurn,
    question: string,
    signal: AbortSignal,
    calls: ModelCall[],
  ): Promise<{ task: AiTask; routedBy: 'BUTTON' | 'ROUTER' | 'RULES' }> {
    if (turn.task) return { task: turn.task, routedBy: 'BUTTON' };
    const { provider, model } = turn.router;
    const key = await this.keys.resolveKey(turn.scope, provider);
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
            input: estimateTokens(ROUTER_PROMPT.length + question.length),
            output: estimateTokens(reply.text.length),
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

  /** The CRM tools of one answer, reading as the asker through the database gate (AI-5). */
  crmTools(actor: Actor, names: Pseudonymizer): CrmTools {
    return new CrmTools(actor, names, {
      leadDetails: this.leadDetails,
      leadList: this.leadList,
      clientDetails: this.clientDetails,
      clientList: this.clientList,
      work: this.work,
      gate: {
        leads: (ids) => this.aiDb.leads(actor, ids),
        clients: (ids) => this.aiDb.clients(actor, ids),
      },
    });
  }

  /**
   * AI-4, AI-12: the prompt. Its head (fixed rules, memory, the screen's data, the summary) stays
   * the same byte for byte across the turns of a conversation, so providers can cache it.
   */
  async messages(
    actor: Actor,
    turn: PreparedTurn,
    names: Pseudonymizer,
    question: string,
    crm: boolean,
    tools: CrmTools,
  ): Promise<BaseMessage[]> {
    const { context, contextRef } = turn.conversation;
    const screen =
      crm && contextRef && (context === 'LEAD' || context === 'CLIENT')
        ? await this.screen(context, contextRef, names, tools)
        : { token: null, data: null };
    const head = [
      systemPrompt(actor, new Date()),
      memoryPrompt(turn.memories),
      contextPrompt(
        context,
        screen.token ? `[${screen.token}]` : null,
        screen.data,
        crm,
      ),
      turn.conversation.summary
        ? `Summary of the earlier part of this conversation:\n${turn.conversation.summary}`
        : null,
    ]
      .filter(Boolean)
      .join('\n\n');
    return [
      new SystemMessage(head),
      ...turn.history.map((message) =>
        message.role === 'USER'
          ? new HumanMessage(names.scrub(message.content))
          : new AIMessage(message.content),
      ),
      new HumanMessage(question),
    ];
  }

  /** The record of a lead or client screen, read now, with its token. */
  private async screen(
    context: 'LEAD' | 'CLIENT',
    ref: string,
    names: Pseudonymizer,
    tools: CrmTools,
  ): Promise<{ token: string | null; data: string | null }> {
    const data =
      context === 'LEAD'
        ? await tools.leadData(ref)
        : await tools.clientData(ref);
    const type = context === 'LEAD' ? 'L' : 'K';
    const token =
      Object.entries(names.map).find(
        ([, entry]) => entry.type === type && entry.ref === ref,
      )?.[0] ?? null;
    return { token, data };
  }

  /**
   * The answer as `delta` pieces, with a `tool` line before each tool call. Every model call is
   * added to `calls` for its usage row; the outcome says what the answer was and whether it failed.
   */
  async *answer(
    setup: AnswerSetup,
    messages: BaseMessage[],
    signal: AbortSignal,
    calls: ModelCall[],
  ): AsyncGenerator<AiStreamEvent, AnswerOutcome> {
    const { provider, model, tier, tools } = setup;
    const byName = new Map(tools.map((item) => [item.name, item]));
    const chat = this.models.create({
      provider,
      apiKey: setup.apiKey,
      model,
      tier,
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
    const outcome: AnswerOutcome = { answer: '', failure: null };
    try {
      for (let round = 0; ; round++) {
        // AI-23: the last round has no tools, so the model must answer
        const runnable =
          withTools && round < MAX_TOOL_ROUNDS ? withTools : lastRound;
        const usage = new StreamUsage(provider);
        let full: AIMessageChunk | undefined;
        for await (const chunk of await runnable.stream(messages, { signal })) {
          usage.observe(chunk);
          full = full ? concat(full, chunk) : chunk;
          const piece = chunk.text;
          if (piece) {
            outcome.answer += piece;
            yield { event: 'delta', data: { text: piece } };
          }
        }
        calls.push({
          feature: 'CHAT',
          tier,
          provider,
          model,
          usage: usage.usage ?? {
            ...NO_USAGE,
            input: estimateTokens(textLength(messages)),
            output: estimateTokens(full?.text.length ?? 0),
          },
          estimated: !usage.usage,
        });
        // Claude may decline a request (stop reason `refusal`) with no text; it reads as a
        // provider failure rather than an empty answer
        if (
          !outcome.answer &&
          full?.response_metadata?.stop_reason === 'refusal'
        ) {
          outcome.failure = 'ai_provider_error';
          break;
        }
        const toolCalls =
          runnable === withTools ? (full?.tool_calls ?? []) : [];
        if (!full || toolCalls.length === 0) break;
        messages.push(full);
        for (const call of toolCalls) {
          yield { event: 'tool', data: { name: call.name } };
          messages.push(await this.callTool(byName, call));
        }
      }
    } catch (error) {
      if (!signal.aborted) {
        outcome.failure = failureOf(error).code;
        this.logger.warn(`AI provider ${provider} failed: ${outcome.failure}`);
      }
    }
    return outcome;
  }

  /** AI-24: a bad input goes back to the model as an error, not to the user. */
  private async callTool(
    byName: Map<string, StructuredToolInterface>,
    call: { name: string; args: Record<string, unknown>; id?: string },
  ): Promise<ToolMessage> {
    const found = byName.get(call.name);
    let content: string;
    try {
      content = found
        ? String(await found.invoke(call.args))
        : `Unknown tool ${call.name}.`;
    } catch (error) {
      content = `Invalid input: ${error instanceof Error ? error.message.slice(0, 300) : 'rejected'}`;
    }
    return new ToolMessage({ content, tool_call_id: call.id ?? call.name });
  }
}
