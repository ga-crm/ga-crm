import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AiModelFactory } from '../../adapters/ai-chat-model.adapter.js';
import type { ChatModelOptions } from '../../adapters/ai-chat-model.adapter.js';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { ScriptedChatModel } from '../../../../../test/support/scripted-chat-model.js';
import type { SeenCall } from '../../../../../test/support/scripted-chat-model.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
type Agent = ReturnType<typeof request.agent>;

const log: SeenCall[] = [];
const chats = () => log.filter((call) => call.kind === 'chat');
const LEARNT = JSON.stringify({
  add: [
    { kind: 'STYLE', content: 'Xưng em với khách, ký tên Lan' },
    // About a lead: refused (decided 30/11/2026, Q-M1)
    { kind: 'HABIT', content: 'Hay gọi [L1] buổi tối' },
    { kind: 'PREFERENCE', content: 'Thích câu trả lời ngắn' },
  ],
});
let memoryReply = LEARNT;

const fakeFactory = {
  create: (options: ChatModelOptions) =>
    new ScriptedChatModel(
      options,
      (call) => {
        if (call.kind === 'router') return { text: 'PLANNING' };
        if (call.kind === 'memory') return { text: memoryReply };
        if (call.kind === 'suggestions') return { text: '[]' };
        return { text: 'Vâng ạ.' };
      },
      log,
    ),
};

const SETTINGS = {
  enabled: true,
  tiers: {
    FAST: { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
    BALANCED: { provider: 'gemini', model: 'gemini-3.8-flash' },
    DEEP: { provider: 'gemini', model: 'gemini-3.1-pro-preview' },
  },
  router: { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  monthlyTokenLimit: 0,
};

/** Slice 7e (decided 30/11/2026): the assistant learns about its user, and the user controls it. */
describe('AI memory (e2e, slice 7e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let um: Agent;

  const as = async (key: string) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(1, key), password: PASSWORD })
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

  const ask = (agent: Agent, id: string, text: string) =>
    agent
      .post(`${API}/ai/conversations/${id}/messages`)
      .send({ text })
      .buffer(true)
      .parse((res, done) => {
        res.on('data', () => undefined);
        res.on('end', () => done(null, ''));
      })
      .expect(200);

  /** A conversation nobody has written in for over half an hour. */
  const goQuiet = (id: string) =>
    ownerDb().query(
      `UPDATE ai_messages SET created_at = created_at - interval '31 minutes' WHERE conversation_id = $1`,
      [id],
    );

  beforeAll(async () => {
    app = await startApp((builder) =>
      builder.overrideProvider(AiModelFactory).useValue(fakeFactory),
    );
    await seedDemoData(app, PASSWORD);
    [head, fc, um] = await Promise.all([as('head'), as('fc'), as('um')]);
    await head
      .put(`${API}/ai/admin/keys/gemini`)
      .send({ apiKey: 'AIzaGoodKey-1234' })
      .expect(200);
    await head.put(`${API}/ai/admin/settings`).send(SETTINGS).expect(204);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  beforeEach(() => {
    log.length = 0;
    memoryReply = LEARNT;
  });

  it('learns from a quiet conversation, keeps only what is about the user, and uses it', async () => {
    const first = await conversation(fc);
    await ask(fc, first, 'Soạn tin cho khách 0912345678, nhớ xưng em và ký tên Lan nhé');
    // Not quiet yet: nothing learnt
    expect(log.some((call) => call.kind === 'memory')).toBe(false);
    await goQuiet(first);

    const second = await conversation(fc);
    log.length = 0;
    await ask(fc, second, 'Hôm nay tôi làm gì?');
    const learning = log.find((call) => call.kind === 'memory')!;
    expect(learning.options.tier).toBe('FAST');
    const sent = learning.messages.map((message) => message.text).join('\n');
    expect(sent).toContain('[sđt]');
    expect(sent).not.toContain('0912345678');

    const { body } = await fc.get(`${API}/ai/memories`).expect(200);
    expect(body.learning).toBe(true);
    expect(
      body.items.map((item: { content: string; source: string }) => [item.content, item.source]),
    ).toEqual(
      expect.arrayContaining([
        ['Xưng em với khách, ký tên Lan', 'AI'],
        ['Thích câu trả lời ngắn', 'AI'],
      ]),
    );
    expect(body.items).toHaveLength(2);

    // The same conversation is not read twice
    log.length = 0;
    await ask(fc, second, 'Còn gì nữa?');
    expect(log.some((call) => call.kind === 'memory')).toBe(false);
    // The next answer knows the user
    expect(chats()[0].messages[0].text).toContain('What you remember about this user');
    expect(chats()[0].messages[0].text).toContain('Xưng em với khách, ký tên Lan');
  });

  it('AI-7: memories are their user’s alone', async () => {
    const { body } = await head.get(`${API}/ai/memories`).expect(200);
    expect(body.items).toEqual([]);
    const mine = (await fc.get(`${API}/ai/memories`).expect(200)).body.items as {
      id: string;
    }[];
    await head
      .patch(`${API}/ai/memories/${mine[0].id}`)
      .send({ kind: 'GOAL', content: 'Ghi đè trộm' })
      .expect(404);
    await head.delete(`${API}/ai/memories/${mine[0].id}`).expect(404);
  });

  it('the user adds, corrects and deletes memories; nothing about clients, numbers or health', async () => {
    const added = await fc
      .post(`${API}/ai/memories`)
      .send({ kind: 'GOAL', content: 'Mục tiêu tháng 12: 5 hợp đồng mới' })
      .expect(201);
    for (const content of [
      'Số của tôi là 0912345678',
      'Hay hẹn [K1] cuối tuần',
      'Đang điều trị huyết áp',
    ]) {
      const { body } = await fc
        .post(`${API}/ai/memories`)
        .send({ kind: 'HABIT', content })
        .expect(400);
      expect(body.error).toBe('ai_memory_unsafe');
    }
    await fc
      .patch(`${API}/ai/memories/${added.body.id}`)
      .send({ kind: 'GOAL', content: 'Mục tiêu tháng 12: 6 hợp đồng mới' })
      .expect(204);
    let items = (await fc.get(`${API}/ai/memories`).expect(200)).body.items as {
      id: string;
      content: string;
      source: string;
    }[];
    expect(items.find((item) => item.id === added.body.id)).toMatchObject({
      content: 'Mục tiêu tháng 12: 6 hợp đồng mới',
      source: 'USER',
    });
    await fc.delete(`${API}/ai/memories/${added.body.id}`).expect(204);
    items = (await fc.get(`${API}/ai/memories`).expect(200)).body.items;
    expect(items.map((item) => item.id)).not.toContain(added.body.id);
  });

  it('decided 30/11/2026: turning learning off stops learning and stops using memories', async () => {
    await fc.put(`${API}/ai/preferences`).send({ memory: false }).expect(204);
    expect((await fc.get(`${API}/ai/preferences`).expect(200)).body).toEqual({
      suggestions: true,
      memory: false,
    });
    const quiet = await conversation(fc);
    await ask(fc, quiet, 'Một câu cũ');
    await goQuiet(quiet);
    const next = await conversation(fc);
    log.length = 0;
    await ask(fc, next, 'Câu mới');
    expect(log.some((call) => call.kind === 'memory')).toBe(false);
    expect(chats()[0].messages[0].text).not.toContain('What you remember');
    await fc.put(`${API}/ai/preferences`).send({ memory: true }).expect(204);

    const { body } = await fc.delete(`${API}/ai/memories`).expect(200);
    expect(body.deleted).toBeGreaterThan(0);
    expect((await fc.get(`${API}/ai/memories`).expect(200)).body.items).toEqual([]);
  });

  it('USER-10, decided 30/11/2026: archiving an account forgets what the assistant learnt', async () => {
    await um
      .post(`${API}/ai/memories`)
      .send({ kind: 'STYLE', content: 'Viết tin nhắn ngắn gọn, lịch sự' })
      .expect(201);
    const {
      rows: [user],
    } = await ownerDb().query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [
      demoEmail(1, 'um'),
    ]);
    const count = async () =>
      (
        await ownerDb().query<{ n: number }>(
          `SELECT count(*)::int AS n FROM ai_memories WHERE user_id = $1`,
          [user.id],
        )
      ).rows[0].n;
    expect(await count()).toBe(1);
    await head
      .post(`${API}/users/${user.id}/archive`)
      .send({ reason: 'Nghỉ việc' })
      .expect((res) => expect([200, 204]).toContain(res.status));
    expect(await count()).toBe(0);
  });
});
