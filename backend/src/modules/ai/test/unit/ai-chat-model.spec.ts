import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { concat } from '@langchain/core/utils/stream';
import type { AIMessageChunk } from '@langchain/core/messages';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { claudeTakesEffort, createChatModel } from '../../adapters/ai-chat-model.adapter.js';
import { AiProviderClient, failureOf } from '../../adapters/ai-provider.adapter.js';
import { addUsage, NO_USAGE, StreamUsage, usageOf } from '../../usage/ai-usage.rules.js';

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

const chunk = (
  delta: Record<string, unknown>,
  finish: string | null = null,
) => ({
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

/** Anthropic: cache reads and writes reported apart from `input_tokens`. */
const ANTHROPIC_USAGE = {
  input_tokens: 200,
  cache_read_input_tokens: 1000,
  cache_creation_input_tokens: 50,
  output_tokens: 35,
};

/** Anthropic streams named events; usage starts on message_start and ends on message_delta. */
const anthropicStream = (res: ServerResponse, model: unknown) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (event: Record<string, unknown>) =>
    res.write(
      `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`,
    );
  send({
    type: 'message_start',
    message: {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { ...ANTHROPIC_USAGE, output_tokens: 1 },
    },
  });
  send({
    type: 'content_block_start',
    index: 0,
    content_block: { type: 'text', text: '' },
  });
  send({
    type: 'content_block_delta',
    index: 0,
    delta: { type: 'text_delta', text: 'Xin ' },
  });
  send({
    type: 'content_block_delta',
    index: 0,
    delta: { type: 'text_delta', text: 'chào' },
  });
  send({ type: 'content_block_stop', index: 0 });
  send({
    type: 'message_delta',
    delta: { stop_reason: 'end_turn', stop_sequence: null },
    usage: { output_tokens: ANTHROPIC_USAGE.output_tokens },
  });
  send({ type: 'message_stop' });
  res.end();
};

function handle(req: IncomingMessage, res: ServerResponse, raw: string) {
  const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  const path = req.url ?? '';
  seen.push({ method: req.method ?? '', path, headers: req.headers, body });
  if (failWith) return json(res, failWith.status, failWith.body);

  if (path === '/qwen/models') return json(res, 404, { error: 'not found' });
  if (path.startsWith('/anthropic/v1/models'))
    return json(res, 200, {
      data: [
        { id: 'claude-haiku-5-5', type: 'model' },
        { id: 'claude-opus-5-5', type: 'model' },
      ],
      has_more: false,
    });
  if (path === '/anthropic/v1/messages') {
    if (body?.stream) return anthropicStream(res, body.model);
    return json(res, 200, {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: body?.model,
      content: [{ type: 'text', text: 'Xin chào' }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: ANTHROPIC_USAGE,
    });
  }
  if (path === '/gemini/models')
    return json(res, 200, {
      data: [
        { id: 'models/gemini-3.5-flash-lite' },
        { id: 'models/text-embedding-004' },
      ],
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

  if (
    path.includes(':generateContent') ||
    path.includes(':streamGenerateContent')
  ) {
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
    expect(call?.path).toContain(
      '/models/gemini-3.5-flash-lite:generateContent',
    );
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

describe('AI-14: Anthropic Claude (added 01/12/2026)', () => {
  it('ChatAnthropic: FAST lowers effort, sends no sampling parameters; cache counted once', async () => {
    const model = createChatModel({
      provider: 'anthropic',
      apiKey: 'sk-ant-test',
      model: 'claude-haiku-5-5',
      tier: 'FAST',
      maxTokens: 400,
      baseUrl: `${base}/anthropic/v1`,
    });
    const { answer, usage } = await streamed('anthropic', model);
    expect(answer.text).toBe('Xin chào');
    const call = seen.at(-1);
    expect(call?.path).toBe('/anthropic/v1/messages');
    // The SDK sends the key as a bearer token, with the API version that rejects sampling
    expect(call?.headers.authorization).toBe('Bearer sk-ant-test');
    expect(call?.headers['anthropic-version']).toBe('2026-10-21');
    const request = lastBody();
    expect(request.model).toBe('claude-haiku-5-5');
    expect(request.max_tokens).toBe(400);
    expect(request.output_config).toEqual({ effort: 'low' });
    expect(request).not.toHaveProperty('temperature');
    expect(request).not.toHaveProperty('top_p');
    expect(request).not.toHaveProperty('thinking');
    expect(usage).toEqual({
      input: 1250,
      cacheRead: 1000,
      cacheWrite: 50,
      output: 35,
      reasoning: 0,
    });
    // Not streamed: the same counts
    expect(usageOf('anthropic', await model.invoke('Chào'))).toEqual(usage);
  });

  it('BALANCED and DEEP leave effort and thinking to the model', async () => {
    const model = createChatModel({
      provider: 'anthropic',
      apiKey: 'k',
      model: 'claude-opus-5-5',
      tier: 'DEEP',
      baseUrl: `${base}/anthropic/v1`,
    });
    await model.invoke('Chào');
    expect(lastBody()).not.toHaveProperty('output_config');
    expect(lastBody()).not.toHaveProperty('thinking');
  });

  it('effort goes only to models that take it', () => {
    for (const model of [
      'claude-haiku-5-5',
      'claude-sonnet-5-5',
      'claude-opus-5-5',
      'claude-fable-5-2',
      'claude-sonnet-4-6',
      'claude-opus-4-5',
    ])
      expect(claudeTakesEffort(model), model).toBe(true);
    for (const model of [
      'claude-haiku-4-5',
      'claude-sonnet-4-5',
      'claude-opus-4-1-20250805',
      'claude-sonnet-4-20250514',
      'claude-3-7-sonnet-latest',
    ])
      expect(claudeTakesEffort(model), model).toBe(false);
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
    const round = {
      input: 10,
      cacheRead: 4,
      cacheWrite: 1,
      output: 3,
      reasoning: 1,
    };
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
    failWith = {
      status: 401,
      body: '{"error":{"message":"Incorrect API key"}}',
    };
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

  it('Anthropic: out of credit reads as a key problem, overloaded as busy', async () => {
    failWith = {
      status: 400,
      body: '{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}',
    };
    await expect(
      client.ping('anthropic', 'k', 'claude-haiku-5-5', `${base}/anthropic/v1`),
    ).rejects.toMatchObject({ code: 'ai_key_invalid' });
    failWith = {
      status: 529,
      body: '{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
    };
    await expect(
      client.ping('anthropic', 'k', 'claude-haiku-5-5', `${base}/anthropic/v1`),
    ).rejects.toMatchObject({ code: 'ai_rate_limited' });
  });

  it('a dropped connection reads as a provider error', () => {
    expect(failureOf(new Error('socket hang up')).code).toBe(
      'ai_provider_error',
    );
  });

  it('lists live chat models, or the known ones where the provider has no list', async () => {
    expect(await client.listModels('gemini', 'k', `${base}/gemini`)).toEqual([
      'gemini-3.5-flash-lite',
    ]);
    expect(await client.listModels('qwen', 'k', `${base}/qwen`)).toContain(
      'qwen3.8-flash',
    );
    // Anthropic: its own key header, one page of up to 1000
    expect(
      await client.listModels('anthropic', 'sk-ant-k', `${base}/anthropic/v1`),
    ).toEqual(['claude-haiku-5-5', 'claude-opus-5-5']);
    expect(seen.at(-1)?.path).toBe('/anthropic/v1/models?limit=1000');
    expect(seen.at(-1)?.headers['x-api-key']).toBe('sk-ant-k');
    expect(seen.at(-1)?.headers).not.toHaveProperty('authorization');
  });
});
