import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AiModelFactory } from '../../adapters/ai-chat-model.adapter.js';
import type { ChatModelOptions } from '../../adapters/ai-chat-model.adapter.js';
import { TenantDb } from '../../../../core/tenancy/tenant-db.js';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';
import { ScriptedChatModel } from '../../../../../test/support/scripted-chat-model.js';
import type { SeenCall } from '../../../../../test/support/scripted-chat-model.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
type Agent = ReturnType<typeof request.agent>;
const ANSWER = 'Chào bạn, đây là **kế hoạch** hôm nay.';

/** Every call the fake provider got; `chats()` keeps the answering calls only. */
const log: SeenCall[] = [];
const chats = () => log.filter((call) => call.kind === 'chat');
let mode: 'answer' | 'reject' = 'answer';

const fakeFactory = {
  create: (options: ChatModelOptions) =>
    new ScriptedChatModel(
      options,
      (call) => {
        if (call.kind === 'router') return { text: 'PLANNING' };
        if (mode === 'reject') return { status: 401 };
        return { text: ANSWER };
      },
      log,
    ),
};

/** Server-sent events as `[event, data]` pairs. */
const events = (raw: string) =>
  raw
    .split('\n\n')
    .filter(Boolean)
    .map((block) => {
      const event = /^event: (.+)$/m.exec(block)?.[1] ?? '';
      const data = /^data: (.+)$/m.exec(block)?.[1] ?? '{}';
      return [event, JSON.parse(data) as Record<string, unknown>] as const;
    });

const sse = (agent: Agent, id: string, text: string) =>
  agent
    .post(`${API}/ai/conversations/${id}/messages`)
    .send({ text })
    .buffer(true)
    .parse((res, done) => {
      let raw = '';
      res.on('data', (part: Buffer) => (raw += part.toString()));
      res.on('end', () => done(null, raw));
    });

describe('AI assistant conversations (e2e, slice 7b-2)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let um: Agent;
  let head2: Agent;
  let fcId: string;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };

  const conversation = async (agent: Agent) =>
    (
      await agent
        .post(`${API}/ai/conversations`)
        .send({ agentId: 'ASSISTANT', context: 'GENERAL' })
        .expect(201)
    ).body.id as string;

  beforeAll(async () => {
    app = await startApp((builder) =>
      builder.overrideProvider(AiModelFactory).useValue(fakeFactory),
    );
    await seedDemoData(app, PASSWORD);
    [head, fc, um, head2] = await Promise.all([
      as('head'),
      as('fc'),
      as('um'),
      as('head', 2),
    ]);
    const { rows } = await ownerDb().query<{ id: string }>(
      `SELECT id FROM users WHERE email = $1`,
      [demoEmail(1, 'fc')],
    );
    fcId = rows[0].id;
  });

  afterAll(async () => {
    await stopApp(app);
  });

  beforeEach(() => {
    log.length = 0;
    mode = 'answer';
  });

  it('AI-13: with AI off the question is refused before any stream', async () => {
    const { body: agents } = await fc.get(`${API}/ai/agents`).expect(200);
    expect(agents).toMatchObject({
      enabled: false,
      items: [
        {
          id: 'ASSISTANT',
          kind: 'ASSISTANT',
          contexts: ['GENERAL', 'LEAD', 'CLIENT', 'LEAD_LIST', 'CLIENT_LIST'],
        },
      ],
    });
    const id = await conversation(fc);
    const { body } = await fc
      .post(`${API}/ai/conversations/${id}/messages`)
      .send({ text: 'Xin chào' })
      .expect(403);
    expect(body.error).toBe('ai_disabled');
    expect(log).toHaveLength(0);
  });

  it('AI-1, AI-4, AI-5: only the assistant and screens that exist, on records the user sees', async () => {
    for (const payload of [
      { agentId: 'COACH', context: 'GENERAL' },
      { agentId: 'ASSISTANT', context: 'REPORTS' },
    ]) {
      const { body } = await fc
        .post(`${API}/ai/conversations`)
        .send(payload)
        .expect(400);
      expect(body.error).toBe('ai_agent_unavailable');
    }
    // A lead screen names its lead
    await fc
      .post(`${API}/ai/conversations`)
      .send({ agentId: 'ASSISTANT', context: 'LEAD' })
      .expect(404);
  });

  it('AI-8, AI-19, AI-35: an answer streams, the question leaves pseudonymised, both are saved', async () => {
    await head
      .put(`${API}/ai/admin/keys/gemini`)
      .send({ apiKey: 'AIzaGoodKey-1234' })
      .expect(200);
    await head
      .put(`${API}/ai/admin/settings`)
      .send({
        enabled: true,
        tiers: {
          FAST: { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
          BALANCED: { provider: 'gemini', model: 'gemini-3.8-flash' },
          DEEP: { provider: 'gemini', model: 'gemini-3.1-pro-preview' },
        },
        router: { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
        monthlyTokenLimit: 0,
      })
      .expect(204);

    const id = await conversation(fc);
    const question = 'Khách số 0912 345 678, mail an@gmail.com: hôm nay tôi nên làm gì?';
    const response = await sse(fc, id, question).expect(200);
    expect(response.headers['content-type']).toContain('text/event-stream');
    const stream = events(response.body as string);
    expect(stream[0]).toEqual([
      'meta',
      expect.objectContaining({
        tier: 'BALANCED',
        provider: 'gemini',
        model: 'gemini-3.8-flash',
      }),
    ]);
    const text = stream
      .filter(([event]) => event === 'delta')
      .map(([, data]) => data.text)
      .join('');
    expect(text).toBe('Chào bạn, đây là **kế hoạch** hôm nay.');
    const done = stream.at(-1)!;
    expect(done[0]).toBe('done');
    // The fake reports no counts, so they are estimated and marked
    expect(done[1].usage).toMatchObject({ estimated: true });

    // The provider got the GA's key, the balanced model, the role and a scrubbed question
    const call = chats()[0];
    expect(call.options).toMatchObject({
      provider: 'gemini',
      apiKey: 'AIzaGoodKey-1234',
      model: 'gemini-3.8-flash',
    });
    const sent = call.messages.map((message) => message.text).join('\n');
    expect(sent).toContain('insurance agent (FC)');
    expect(sent).toContain('[sđt]');
    expect(sent).toContain('[email]');
    expect(sent).not.toContain('0912');
    expect(sent).not.toContain('an@gmail.com');

    const { body } = await fc.get(`${API}/ai/conversations/${id}`).expect(200);
    expect(body.conversation.title).toBe(question.slice(0, 80));
    // AI-20: the user's words are kept as typed
    expect(body.messages.map((m: { role: string; content: string }) => [m.role, m.content])).toEqual([
      ['USER', question],
      ['ASSISTANT', text],
    ]);
    const list = await fc.get(`${API}/ai/conversations`).expect(200);
    expect(list.body.items[0]).toMatchObject({ id, title: question.slice(0, 80) });

    // AI-13: the GA's usage counts the answer
    const settings = await head.get(`${API}/ai/admin/settings`).expect(200);
    expect(settings.body.usedThisMonth).toBeGreaterThan(0);

    // The next question carries the earlier turns
    await sse(fc, id, 'Còn ngày mai?').expect(200);
    expect(chats()[1].messages.map((m) => m.text)).toEqual(
      expect.arrayContaining([text, 'Còn ngày mai?']),
    );
  });

  it('AI-7: a conversation is its owner’s alone, even for the GA director', async () => {
    const id = await conversation(fc);
    await sse(fc, id, 'Riêng tư').expect(200);
    for (const other of [um, head, head2]) {
      await other.get(`${API}/ai/conversations/${id}`).expect(404);
      await other.delete(`${API}/ai/conversations/${id}`).expect(404);
      await other
        .post(`${API}/ai/conversations/${id}/messages`)
        .send({ text: 'xem trộm' })
        .expect(404);
      const { body } = await other.get(`${API}/ai/conversations`).expect(200);
      expect(body.items.map((item: { id: string }) => item.id)).not.toContain(id);
    }
  });

  it('AI-7: the database itself hides conversations of other users, even without a user filter', async () => {
    const tenantDb = app.get(TenantDb);
    const {
      rows: [{ tenant_id: tenantId }],
    } = await ownerDb().query<{ tenant_id: string }>(
      `SELECT tenant_id FROM users WHERE id = $1`,
      [fcId],
    );
    const count = (userId: string | null) =>
      tenantDb.run({ tenantId }, async (db) => {
        if (userId)
          await db.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
        const [conversations] = (await db.query(
          `SELECT count(*)::int AS n FROM ai_conversations`,
        )) as { n: number }[];
        const [messages] = (await db.query(
          `SELECT count(*)::int AS n FROM ai_messages`,
        )) as { n: number }[];
        return conversations.n + messages.n;
      });
    expect(await count(fcId)).toBeGreaterThan(0);
    // No user pinned: nothing
    expect(await count(null)).toBe(0);
    // Another user of the same GA: nothing of the FC's
    const {
      rows: [{ id: otherId }],
    } = await ownerDb().query<{ id: string }>(
      `SELECT id FROM users WHERE tenant_id = $1 AND id <> $2 LIMIT 1`,
      [tenantId, fcId],
    );
    expect(await count(otherId)).toBe(0);
  });

  it('AI-16: a provider error ends the stream with its code and saves no answer', async () => {
    const id = await conversation(fc);
    mode = 'reject';
    const response = await sse(fc, id, 'Có ai không?').expect(200);
    expect(events(response.body as string).at(-1)).toEqual([
      'error',
      { error: 'ai_key_invalid' },
    ]);
    const { body } = await fc.get(`${API}/ai/conversations/${id}`).expect(200);
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(['USER']);
  });

  it('AI-36: deleting conversations keeps the usage counts', async () => {
    const before = (await head.get(`${API}/ai/admin/settings`).expect(200)).body
      .usedThisMonth as number;
    const id = await conversation(fc);
    await fc.delete(`${API}/ai/conversations/${id}`).expect(204);
    await fc.get(`${API}/ai/conversations/${id}`).expect(404);
    const { body } = await fc.delete(`${API}/ai/conversations`).expect(200);
    expect(body.deleted).toBeGreaterThan(0);
    expect(
      (await fc.get(`${API}/ai/conversations`).expect(200)).body.items,
    ).toEqual([]);
    const after = (await head.get(`${API}/ai/admin/settings`).expect(200)).body
      .usedThisMonth as number;
    expect(after).toBe(before);
  });
});
