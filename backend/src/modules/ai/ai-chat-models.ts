import { Injectable } from '@nestjs/common';
import { ChatDeepSeek } from '@langchain/deepseek';
import { ChatGoogle } from '@langchain/google';
import { ChatOpenAI } from '@langchain/openai';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { providerOf } from './ai-providers.js';
import type { AiTier } from './ai-providers.js';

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
