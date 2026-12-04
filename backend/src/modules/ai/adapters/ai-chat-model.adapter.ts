import { Injectable } from '@nestjs/common';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatDeepSeek } from '@langchain/deepseek';
import { ChatGoogle } from '@langchain/google';
import { ChatOpenAI } from '@langchain/openai';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { providerOf } from './ai-providers.constants.js';
import type { AiTier } from './ai-providers.constants.js';

/** One provider call fails fast and the gateway decides what next (AI-16, fallback in 7b-3). */
const MAX_RETRIES = 1;

export interface ChatModelOptions {
  provider: string;
  /** The GA's key or the platform's (AI-15), opened just before the call. */
  apiKey: string;
  model: string;
  /** AI-11: FAST keeps thinking off or at its floor, since thinking is billed as output. */
  tier: AiTier;
  maxTokens?: number;
  /** Tests point the model at a local fake provider; production uses the registry's URL. */
  baseUrl?: string;
}

/**
 * Claude models that take `output_config.effort`: Opus 4.5, every 4.6 and later model, and the
 * Haiku, Sonnet, Opus, Fable and Mythos 5 lines. Older ids (Haiku 4.5, Sonnet 4.5, the 3 line)
 * reject it.
 */
export function claudeTakesEffort(model: string): boolean {
  const found = /(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d+))?/.exec(model);
  if (!found) return false;
  const major = Number(found[2]);
  const minor = found[3] && found[3].length < 3 ? Number(found[3]) : 0;
  if (major >= 5) return true;
  if (major < 4) return false;
  return minor >= 6 || (found[1] === 'opus' && minor === 5);
}

/**
 * AI-14: the LangChain chat model for one call. A new instance per call, so a GA's key never
 * outlives the request that opened it.
 *
 * Use `.invoke()` or `.stream()`, never the `streaming: true` constructor flag: with it,
 * ChatOpenAI estimates token counts with tiktoken tables it downloads from the internet
 * (langchainjs#11944), and AI-38 needs the provider's own counts.
 */
export function createChatModel(options: ChatModelOptions): BaseChatModel {
  const entry = providerOf(options.provider);
  if (!entry) throw new Error(`Unknown AI provider ${options.provider}`);
  const fast = options.tier === 'FAST';
  switch (entry.integration) {
    case 'google':
      return new ChatGoogle({
        model: options.model,
        apiKey: options.apiKey,
        maxOutputTokens: options.maxTokens,
        maxRetries: MAX_RETRIES,
        // Gemini 3 and later cannot turn thinking off; "minimal" is the floor
        ...(fast ? { reasoningEffort: 'minimal' as const } : {}),
        ...(options.baseUrl ? { endpoint: options.baseUrl } : {}),
      });
    case 'deepseek':
      return new ChatDeepSeek({
        model: options.model,
        apiKey: options.apiKey,
        maxTokens: options.maxTokens,
        maxRetries: MAX_RETRIES,
        streamUsage: true,
        // Thinking is on by default
        ...(fast ? { modelKwargs: { thinking: { type: 'disabled' } } } : {}),
        configuration: { baseURL: options.baseUrl ?? entry.baseUrl },
      });
    case 'anthropic':
      return new ChatAnthropic({
        model: options.model,
        apiKey: options.apiKey,
        maxTokens: options.maxTokens,
        maxRetries: MAX_RETRIES,
        streamUsage: true,
        // No temperature or top_p: current Claude models reject sampling parameters. Thinking is
        // left at the model's default (adaptive; Opus 5.5 cannot turn it off), and FAST lowers
        // effort instead, which also cuts thinking.
        ...(fast && claudeTakesEffort(options.model)
          ? { outputConfig: { effort: 'low' as const } }
          : {}),
        // The registry's URL ends in /v1 (for `/models`); the SDK adds /v1 itself
        ...(options.baseUrl
          ? { anthropicApiUrl: options.baseUrl.replace(/\/v1\/?$/, '') }
          : {}),
      });
    case 'openai':
      return new ChatOpenAI({
        model: options.model,
        apiKey: options.apiKey,
        maxTokens: options.maxTokens,
        maxRetries: MAX_RETRIES,
        streamUsage: true,
        // Compatible endpoints speak Chat Completions, not OpenAI's Responses API
        useResponsesApi: false,
        // Qwen 3.7, 3.8 and 4 think by default
        ...(fast ? { modelKwargs: { enable_thinking: false } } : {}),
        configuration: { baseURL: options.baseUrl ?? entry.baseUrl },
      });
  }
}

/** The chat model factory as a Nest provider, so e2e tests swap in a fake model. */
@Injectable()
export class AiModelFactory {
  create(options: ChatModelOptions): BaseChatModel {
    return createChatModel(options);
  }
}
