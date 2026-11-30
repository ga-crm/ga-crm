import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { concat } from '@langchain/core/utils/stream';
import type { AIMessageChunk } from '@langchain/core/messages';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createChatModel } from './ai-chat-models.js';
import { AiProviderClient, failureOf } from './ai-provider.client.js';
import { addUsage, NO_USAGE, StreamUsage, usageOf } from './ai-usage.js';

/**
 * AI-14: each provider's LangChain integration against a local fake of that provider, so the
 * request it sends and the usage it reads are checked without the internet.
 *
 * The response bodies follow each provider's documentation of 30/11/2026
 * (docs/research/tro-ly-ai-ca-nhan-langchain.md, section 3.1). Replace them with recorded responses
 * once a real key is available.
 */

interface Seen {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  body: Record<string, unknown> | null;
}

const seen: Seen[] = [];
let failWith: { status: number; body: string } | null = null;
let server: Server;
let base: string;

const sse = (res: ServerResponse, events: unknown[], done = true) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  for (const event of events) res.write(`data: ${JSON.stringify(event)}\n\n`);
  if (done) res.write('data: [DONE]\n\n');
  res.end();
};

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

const chunk = (delta: Record<string, unknown>, finish: string | null = null) => ({
  id: 'c1',
  object: 'chat.completion.chunk',
  created: 1,
  model: 'm',
  choices: [{ index: 0, delta, finish_reason: finish }],
});

/** Qwen: usage on a final chunk with no choices; cached tokens in prompt_tokens_details. */
const QWEN_USAGE = {
  prompt_tokens: 1200,
  completion_tokens: 40,
  total_tokens: 1240,
  prompt_tokens_details: { cached_tokens: 1024 },
  completion_tokens_details: { reasoning_tokens: 0 },
};

/** DeepSeek: usage on the last content chunk; cache hits as prompt_cache_hit_tokens. */
const DEEPSEEK_USAGE = {
  prompt_tokens: 900,
  completion_tokens: 60,
  total_tokens: 960,
  prompt_cache_hit_tokens: 640,
  prompt_cache_miss_tokens: 260,
  completion_tokens_details: { reasoning_tokens: 20 },
};

/** Gemini native API: thoughts are reported apart from the answer. */
const GEMINI_USAGE = {
  promptTokenCount: 5000,
  cachedContentTokenCount: 4096,
  candidatesTokenCount: 30,
  thoughtsTokenCount: 12,
  totalTokenCount: 5042,
};

function handle(req: IncomingMessage, res: ServerResponse, raw: string) {
  const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  const path = req.url ?? '';
  seen.push({ method: req.method ?? '', path, headers: req.headers, body });
  if (failWith) return json(res, failWith.status, failWith.body);

  if (path === '/qwen/models') return json(res, 404, { error: 'not found' });
  if (path === '/gemini/models')
    return json(res, 200, {
      data: [{ id: 'models/gemini-3.5-flash-lite' }, { id: 'models/text-embedding-004' }],
    });

  if (path.endsWith('/chat/completions')) {
    const provider = path.split('/')[1];
    const usage = provider === 'deepseek' ? DEEPSEEK_USAGE : QWEN_USAGE;
    if (!body?.stream)
      return json(res, 200, {
        id: 'r1',
        object: 'chat.completion',
        created: 1,
        model: body?.model,
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: 'Xin chào' },
            finish_reason: 'stop',
          },
        ],
        usage,
      });
    // A stream cut off before its usage chunk
    if (provider === 'cut')
      return sse(res, [chunk({ role: 'assistant', content: 'Xin ' })], false);
    if (provider === 'deepseek')
      return sse(res, [
        chunk({ role: 'assistant', content: 'Xin ' }),
        { ...chunk({ content: 'chào' }, 'stop'), usage },
      ]);
    return sse(res, [
      chunk({ role: 'assistant', content: 'Xin ' }),
      chunk({ content: 'chào' }, 'stop'),
      { ...chunk({}), choices: [], usage },
    ]);
  }

  if (path.includes(':generateContent') || path.includes(':streamGenerateContent')) {
    const answer = {
      candidates: [
        {
          content: { role: 'model', parts: [{ text: 'Xin chào' }] },
          finishReason: 'STOP',
          index: 0,
        },
      ],
      usageMetadata: GEMINI_USAGE,
      modelVersion: 'gemini-3.5-flash-lite',
    };
    if (path.includes(':streamGenerateContent'))
      return sse(res, [answer], false);
    return json(res, 200, answer);
  }
  json(res, 404, { error: `no fake for ${path}` });
}

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (part: Buffer) => (raw += part.toString()));
    req.on('end', () => handle(req, res, raw));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  seen.length = 0;
  failWith = null;
});

const lastBody = () => seen.at(-1)?.body ?? {};

/** The streamed answer, and its usage read the way the gateway will read it. */
const streamed = async (
  provider: string,
  model: ReturnType<typeof createChatModel>,
) => {
  const tracker = new StreamUsage(provider);
  let total: AIMessageChunk | undefined;
  for await (const part of await model.stream('Chào bạn')) {
    tracker.observe(part);
    total = total ? concat(total, part) : part;
  }
  if (!total) throw new Error('empty stream');
  return { answer: total, usage: tracker.usage };
};

describe('AI-14: provider integrations', () => {
  it('Qwen through ChatOpenAI: FAST turns thinking off; a stream asks for and reads usage', async () => {
    const model = createChatModel({
      provider: 'qwen',
      apiKey: 'qwen-key',
      model: 'qwen3.8-flash',
      tier: 'FAST',
      maxTokens: 200,
      baseUrl: `${base}/qwen`,
    });
    const { answer, usage } = await streamed('qwen', model);
    expect(answer.content).toBe('Xin chào');
    const request = lastBody();
    expect(seen.at(-1)?.path).toBe('/qwen/chat/completions');
    expect(seen.at(-1)?.headers.authorization).toBe('Bearer qwen-key');
    expect(request.model).toBe('qwen3.8-flash');
    expect(request.enable_thinking).toBe(false);
    expect(request.stream_options).toEqual({ include_usage: true });
    expect(usage).toEqual({
      input: 1200,
      cacheRead: 1024,
      cacheWrite: 0,
      output: 40,
      reasoning: 0,
    });
  });

  it('Qwen BALANCED leaves thinking to the model', async () => {
    const model = createChatModel({
      provider: 'qwen',
      apiKey: 'k',
      model: 'qwen3.7-plus',
      tier: 'BALANCED',
      baseUrl: `${base}/qwen`,
    });
    await model.invoke('Chào');
    expect(lastBody()).not.toHaveProperty('enable_thinking');
  });

  it('DeepSeek: FAST disables thinking; cache hits are read from its own field', async () => {
    const model = createChatModel({
      provider: 'deepseek',
      apiKey: 'ds-key',
      model: 'deepseek-flash',
      tier: 'FAST',
      baseUrl: `${base}/deepseek`,
    });
    const { answer, usage } = await streamed('deepseek', model);
    expect(answer.content).toBe('Xin chào');
    expect(lastBody().thinking).toEqual({ type: 'disabled' });
    expect(usage).toEqual({
      input: 900,
      cacheRead: 640,
      cacheWrite: 0,
      output: 60,
      reasoning: 20,
    });
    // Not streamed: the same counts
    const once = await model.invoke('Chào');
    expect(usageOf('deepseek', once)?.cacheRead).toBe(640);
  });

  it('Gemini through ChatGoogle: native API, thinking at its floor, cache and thoughts counted', async () => {
    const model = createChatModel({
      provider: 'gemini',
      apiKey: 'AIza-key',
      model: 'gemini-3.5-flash-lite',
      tier: 'FAST',
      maxTokens: 300,
      baseUrl: base,
    });
    const answer = await model.invoke('Chào bạn');
    expect(answer.content).toBe('Xin chào');
    const call = seen.at(-1);
    expect(call?.path).toContain('/models/gemini-3.5-flash-lite:generateContent');
    // The key travels in a header, never in the URL
    expect(call?.path).not.toContain('AIza-key');
    const config = lastBody().generationConfig as Record<string, unknown>;
    expect(config.maxOutputTokens).toBe(300);
    expect(usageOf('gemini', answer)).toEqual({
      input: 5000,
      cacheRead: 4096,
      cacheWrite: 0,
      // Answer and thoughts are both billed as output
      output: 42,
      reasoning: 12,
    });

    const flowing = await streamed('gemini', model);
    expect(seen.at(-1)?.path).toContain(':streamGenerateContent');
    expect(flowing.usage?.cacheRead).toBe(4096);
    expect(flowing.usage?.output).toBe(42);
  });
});

describe('AI-38: usage', () => {
  it('a stream that ends before its usage has no usage, so the caller estimates', async () => {
    const model = createChatModel({
      provider: 'qwen',
      apiKey: 'k',
      model: 'qwen3.8-flash',
      tier: 'FAST',
      baseUrl: `${base}/cut`,
    });
    const { answer, usage } = await streamed('qwen', model);
    expect(answer.content).toBe('Xin ');
    expect(usage).toBeNull();
  });

  it('a message without usage reads as unknown, not as zero', () => {
    expect(usageOf('qwen', undefined)).toBeNull();
  });

  it('tool rounds add up', () => {
    const round = { input: 10, cacheRead: 4, cacheWrite: 1, output: 3, reasoning: 1 };
    expect(addUsage(addUsage(NO_USAGE, round), round)).toEqual({
      input: 20,
      cacheRead: 8,
      cacheWrite: 2,
      output: 6,
      reasoning: 2,
    });
  });
});

describe('AI-16, AI-17: the settings client', () => {
  const client = new AiProviderClient();

  it('pings through the integration with 5 tokens', async () => {
    await client.ping('qwen', 'k', 'qwen3.8-flash', `${base}/qwen`);
    expect(lastBody().max_tokens).toBe(5);
    await client.ping('gemini', 'k', 'gemini-3.5-flash-lite', base);
    expect(
      (lastBody().generationConfig as Record<string, unknown>).maxOutputTokens,
    ).toBe(5);
  });

  it('reads provider errors as the codes of file 20', async () => {
    failWith = { status: 401, body: '{"error":{"message":"Incorrect API key"}}' };
    await expect(
      client.ping('deepseek', 'bad', 'deepseek-flash', `${base}/deepseek`),
    ).rejects.toMatchObject({ code: 'ai_key_invalid' });

    failWith = {
      status: 400,
      body: '{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT"}}',
    };
    await expect(
      client.ping('gemini', 'bad', 'gemini-3.5-flash-lite', base),
    ).rejects.toMatchObject({ code: 'ai_key_invalid' });

    failWith = { status: 404, body: '{"error":{"message":"model not found"}}' };
    await expect(
      client.ping('qwen', 'k', 'gone', `${base}/qwen`),
    ).rejects.toMatchObject({ code: 'ai_model_unavailable' });

    failWith = { status: 429, body: '{"error":{"message":"slow down"}}' };
    await expect(
      client.ping('qwen', 'k', 'qwen3.8-flash', `${base}/qwen`),
    ).rejects.toMatchObject({ code: 'ai_rate_limited' });
  });

  it('a dropped connection reads as a provider error', () => {
    expect(failureOf(new Error('socket hang up')).code).toBe('ai_provider_error');
  });

  it('lists live chat models, or the known ones where the provider has no list', async () => {
    expect(await client.listModels('gemini', 'k', `${base}/gemini`)).toEqual([
      'gemini-3.5-flash-lite',
    ]);
    expect(await client.listModels('qwen', 'k', `${base}/qwen`)).toContain(
      'qwen3.8-flash',
    );
  });
});
