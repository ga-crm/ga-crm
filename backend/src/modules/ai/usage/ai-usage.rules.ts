import type { AIMessage, AIMessageChunk } from '@langchain/core/messages';

/**
 * AI-35, AI-38: the tokens one model call used, the same shape for every provider.
 * - `input` counts every prompt token, cached or not; `cacheRead` and `cacheWrite` are parts of it.
 * - `output` counts every generated token, thinking included; `reasoning` is the thinking part.
 */
export interface AiUsage {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  reasoning: number;
}

export const NO_USAGE: AiUsage = {
  input: 0,
  cacheRead: 0,
  cacheWrite: 0,
  output: 0,
  reasoning: 0,
};

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : 0;

type RawUsage = Record<string, unknown> & {
  prompt_tokens_details?: Record<string, unknown> | null;
};

/**
 * The provider's own usage object, kept by the OpenAI-compatible integrations in
 * `response_metadata.usage` (both streamed and not).
 */
function rawUsageOf(message: AIMessage | AIMessageChunk): RawUsage | null {
  const raw = (message.response_metadata as { usage?: unknown } | undefined)
    ?.usage;
  return raw && typeof raw === 'object' ? (raw as RawUsage) : null;
}

/**
 * The usage of one model call, or null when the provider sent none (a stream the user stopped
 * may end before the usage chunk); the caller then estimates and marks the row as estimated.
 *
 * LangChain's `usage_metadata` is the base. DeepSeek reports cache hits as its own
 * `prompt_cache_hit_tokens`, documented both at the top of `usage` and inside
 * `prompt_tokens_details`, so both places are read.
 */
export function usageOf(
  provider: string,
  message: AIMessage | AIMessageChunk | undefined,
): AiUsage | null {
  const meta = message?.usage_metadata;
  if (!message || !meta) return null;
  const usage: AiUsage = {
    input: count(meta.input_tokens),
    cacheRead: count(meta.input_token_details?.cache_read),
    cacheWrite: count(meta.input_token_details?.cache_creation),
    output: count(meta.output_tokens),
    reasoning: count(meta.output_token_details?.reasoning),
  };
  if (provider === 'deepseek') {
    const raw = rawUsageOf(message);
    const hit =
      raw?.prompt_cache_hit_tokens ??
      raw?.prompt_tokens_details?.prompt_cache_hit_tokens;
    if (count(hit) > usage.cacheRead) usage.cacheRead = count(hit);
  }
  if (usage.input === 0 && usage.output === 0) return null;
  // A provider never reports more cached or thinking tokens than the totals they belong to
  usage.cacheRead = Math.min(usage.cacheRead, usage.input);
  usage.cacheWrite = Math.min(usage.cacheWrite, usage.input - usage.cacheRead);
  usage.reasoning = Math.min(usage.reasoning, usage.output);
  return usage;
}

/**
 * The usage of a streamed call, read chunk by chunk. Providers send it on different chunks
 * (DeepSeek on the last content chunk, Qwen on a final chunk without choices), and joining chunks
 * with `concat` adds up their raw `usage` objects, so DeepSeek's cache hits would count twice.
 * The tracker keeps the last chunk that carries usage instead.
 */
export class StreamUsage {
  private latest: AiUsage | null = null;

  constructor(private readonly provider: string) {}

  observe(chunk: AIMessageChunk): void {
    const usage = usageOf(this.provider, chunk);
    if (usage) this.latest = usage;
  }

  /** Null when the stream ended before any usage arrived (stopped by the user, cut off). */
  get usage(): AiUsage | null {
    return this.latest;
  }
}

/** AI-23: one answer may take several model calls (tool rounds); its usage is their sum. */
export function addUsage(total: AiUsage, part: AiUsage): AiUsage {
  return {
    input: total.input + part.input,
    cacheRead: total.cacheRead + part.cacheRead,
    cacheWrite: total.cacheWrite + part.cacheWrite,
    output: total.output + part.output,
    reasoning: total.reasoning + part.reasoning,
  };
}

/** No counts from the provider (a stopped stream): about 3 characters a token for Vietnamese. */
export const estimateTokens = (chars: number): number => Math.ceil(chars / 3);
