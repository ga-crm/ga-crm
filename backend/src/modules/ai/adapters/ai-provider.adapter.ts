import { Injectable } from '@nestjs/common';
import { createChatModel } from './ai-chat-model.adapter.js';
import {
  chatModels,
  knownModelsOf,
  providerErrorCode,
  providerOf,
} from './ai-providers.constants.js';
import type { ProviderErrorCode } from './ai-providers.constants.js';

const TIMEOUT_MS = 15_000;

/** A provider call that failed, with the error code of file 20 it reads as. */
export class AiProviderFailure extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    readonly status?: number,
  ) {
    super(code);
  }
}

/**
 * AI-16: what an error thrown by a LangChain integration reads as. The OpenAI SDK (ChatOpenAI,
 * ChatDeepSeek) puts the HTTP status in `status`, ChatGoogle in `statusCode`; a timeout or a
 * dropped connection has neither.
 */
export function failureOf(error: unknown): AiProviderFailure {
  if (error instanceof AiProviderFailure) return error;
  const fields = (error ?? {}) as {
    status?: unknown;
    statusCode?: unknown;
    response?: { status?: unknown };
    message?: unknown;
  };
  const status = [
    fields.status,
    fields.statusCode,
    fields.response?.status,
  ].find((value): value is number => typeof value === 'number');
  if (status === undefined) return new AiProviderFailure('ai_provider_error');
  const message =
    typeof fields.message === 'string' ? fields.message.slice(0, 2000) : '';
  return new AiProviderFailure(providerErrorCode(status, message), status);
}

/**
 * AI-16, AI-17: the calls the settings screen makes to a provider. Kept apart so tests replace
 * it and never reach the internet. `baseUrl` points every call at a fake provider in tests.
 */
@Injectable()
export class AiProviderClient {
  /** AI-17: the chat models the key can use, read from the provider's `/models`. */
  async listModels(
    provider: string,
    apiKey: string,
    baseUrl?: string,
  ): Promise<string[]> {
    const entry = providerOf(provider);
    if (!entry) throw new AiProviderFailure('ai_provider_error');
    let response: Response;
    try {
      // Anthropic's `/v1/models` takes its own key header and pages at 20 by default
      const anthropic = entry.integration === 'anthropic';
      response = await fetch(
        `${baseUrl ?? entry.baseUrl}/models${anthropic ? '?limit=1000' : ''}`,
        {
          headers: anthropic
            ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
            : { Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
    } catch {
      throw new AiProviderFailure('ai_provider_error');
    }
    // A provider without the route (Qwen documents none) offers its known models instead
    const known = knownModelsOf(provider);
    if (response.status === 404 && known.length > 0) return [...known];
    if (!response.ok) {
      const message = await response.text().catch(() => '');
      throw new AiProviderFailure(
        providerErrorCode(response.status, message.slice(0, 2000)),
        response.status,
      );
    }
    const body = (await response.json().catch(() => ({}))) as {
      data?: { id?: string }[];
    };
    return chatModels((body.data ?? []).map((item) => item.id ?? ''));
  }

  /**
   * AI-16: a minimal request (5 tokens) through the same LangChain integration the assistant
   * uses, so a key that passes here works for answers too.
   */
  async ping(
    provider: string,
    apiKey: string,
    model: string,
    baseUrl?: string,
  ): Promise<void> {
    if (!providerOf(provider)) throw new AiProviderFailure('ai_provider_error');
    const chat = createChatModel({
      provider,
      apiKey,
      model,
      tier: 'FAST',
      maxTokens: 5,
      baseUrl,
    });
    try {
      await chat.invoke('ping', { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      throw failureOf(error);
    }
  }
}
