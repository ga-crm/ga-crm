import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AiModelFactory } from '../../adapters/ai-chat-model.adapter.js';
import type { ChatModelOptions } from '../../adapters/ai-chat-model.adapter.js';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { newClientCode } from '../../../../../test/support/clients.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { ScriptedChatModel } from '../../../../../test/support/scripted-chat-model.js';
import type {
  Reply,
  SeenCall,
} from '../../../../../test/support/scripted-chat-model.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const UM = '00100003';
type Agent = ReturnType<typeof request.agent>;

const log: SeenCall[] = [];
const chats = () => log.filter((call) => call.kind === 'chat');
let routerAnswer = 'PLANNING';
let chatScript: (call: SeenCall) => Reply = () => ({ text: 'Đã rõ.' });
const SUGGESTIONS = JSON.stringify([
  {
    label: 'Soạn tin cho [L1]',
    text: 'Soạn tin Zalo hẹn gặp [L1]',
    task: 'CREATIVE',
  },
  {
    label: 'Kế hoạch ngày mai',
    text: 'Lên kế hoạch ngày mai',
    task: 'PLANNING',
  },
]);
let suggestionsReply = SUGGESTIONS;

const fakeFactory = {
  create: (options: ChatModelOptions) =>
    new ScriptedChatModel(
      options,
      (call) => {
        if (call.kind === 'router') return { text: routerAnswer };
        if (call.kind === 'summary')
          return { text: 'Tóm tắt: người dùng hỏi về [L1] nhiều lần.' };
        if (call.kind === 'suggestions') return { text: suggestionsReply };
        return chatScript(call);
      },
      log,
    ),
};

/** The tool results a chat call has seen so far. */
const toolResults = (call: SeenCall) =>
  call.messages
    .filter((message) => message.getType() === 'tool')
    .map((message) => message.text);

const events = (raw: string) =>
  raw
    .split('\n\n')
    .filter(Boolean)
    .map((block) => {
      const event = /^event: (.+)$/m.exec(block)?.[1] ?? '';
      const data = /^data: (.+)$/m.exec(block)?.[1] ?? '{}';
      return [event, JSON.parse(data) as Record<string, unknown>] as const;
    });

const ask = async (agent: Agent, id: string, text: string, task?: string) => {
  const response = await agent
    .post(`${API}/ai/conversations/${id}/messages`)
    .send({ text, ...(task ? { task } : {}) })
    .buffer(true)
    .parse((res, done) => {
      let raw = '';
      res.on('data', (part: Buffer) => (raw += part.toString()));
      res.on('end', () => done(null, raw));
    })
    .expect(200);
  return events(response.body as string);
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

describe('AI assistant reading the CRM (e2e, slice 7b-3)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let admin: Agent;
  let fcLead: string;
  let umLead: string;

  const as = async (key: string) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(1, key), password: PASSWORD })
      .expect(200);
    return agent;
  };

  const conversation = async (
    agent: Agent,
    context = 'GENERAL',
    contextRef?: string,
    status = 201,
  ) =>
    (
      await agent
        .post(`${API}/ai/conversations`)
        .send({ agentId: 'ASSISTANT', context, contextRef })
        .expect(status)
    ).body as { id: string; error?: string };

  const lead = async (fullName: string, phone: string, agentCode: string) =>
    (
      await head
        .post(`${API}/leads`)
        .send({
          fullName,
          phone,
          source: 'Facebook',
          consent: true,
          assignedAgentCode: agentCode,
        })
        .expect(201)
    ).body.id as string;

  const aiReads = async () =>
    (
      await ownerDb().query<{
        entity: string;
        entity_id: string | null;
        meta: Record<string, unknown>;
      }>(
        `SELECT entity, entity_id, meta FROM audit_events WHERE action = 'AI_READ' ORDER BY at`,
      )
    ).rows;

  beforeAll(async () => {
    app = await startApp((builder) =>
      builder.overrideProvider(AiModelFactory).useValue(fakeFactory),
    );
    await seedDemoData(app, PASSWORD);
    [head, fc, admin] = await Promise.all([as('head'), as('fc'), as('admin')]);
    await head
      .put(`${API}/ai/admin/keys/gemini`)
      .send({ apiKey: 'AIzaGoodKey-1234' })
      .expect(200);
    await head.put(`${API}/ai/admin/settings`).send(SETTINGS).expect(204);
    fcLead = await lead('Trần Văn Khách', '0934111222', FC);
    umLead = await lead('Lê Thị Ngoài', '0934333444', UM);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  beforeEach(() => {
    log.length = 0;
    routerAnswer = 'PLANNING';
    chatScript = () => ({ text: 'Đã rõ.' });
    suggestionsReply = SUGGESTIONS;
  });

  it('AI-9, AI-10: the router picks the tier; rules stand in for it; a quick question skips it', async () => {
    const { id } = await conversation(fc);
    routerAnswer = 'LOOKUP';
    let stream = await ask(fc, id, 'Tôi có bao nhiêu lead?');
    expect(stream[0][1]).toMatchObject({
      task: 'LOOKUP',
      tier: 'FAST',
      model: 'gemini-3.5-flash-lite',
      routedBy: 'ROUTER',
    });

    routerAnswer = 'không biết';
    stream = await ask(fc, id, 'Soạn tin Zalo chúc mừng khách');
    expect(stream[0][1]).toMatchObject({
      task: 'CREATIVE',
      tier: 'BALANCED',
      routedBy: 'RULES',
    });

    log.length = 0;
    stream = await ask(fc, id, 'Lead nào nên ưu tiên?', 'ANALYSIS');
    expect(stream[0][1]).toMatchObject({
      task: 'ANALYSIS',
      tier: 'DEEP',
      model: 'gemini-3.1-pro-preview',
      routedBy: 'BUTTON',
    });
    expect(log.some((call) => call.kind === 'router')).toBe(false);
    // CHAT never gets tools
    routerAnswer = 'CHAT';
    log.length = 0;
    await ask(fc, id, 'Cảm ơn');
    expect(chats()[0].tools).toBeNull();
  });

  it('AI-23, AI-19, AI-6, rule 3: tools read only the user’s leads, as tokens, and every read is audited', async () => {
    const before = (await aiReads()).length;
    const { id } = await conversation(fc);
    chatScript = (call) => {
      const results = toolResults(call);
      if (results.length === 0)
        return { toolCalls: [{ name: 'list_leads', args: { view: 'all' } }] };
      if (results.length === 1) {
        const token = /"lead":"\[(L\d+)\]"/.exec(results[0])?.[1] ?? 'L0';
        return { toolCalls: [{ name: 'get_lead', args: { lead: token } }] };
      }
      return { text: 'Hãy gọi [L1] trước.' };
    };
    const stream = await ask(fc, id, 'Hôm nay tôi nên gọi ai?');
    expect(
      stream.filter(([event]) => event === 'tool').map(([, data]) => data.name),
    ).toEqual(['list_leads', 'get_lead']);
    const done = stream.find(([event]) => event === 'done')![1];
    // AI-20: the browser gets the name, the model never did
    expect(done.names).toMatchObject({ L1: 'Trần Văn Khách' });

    const last = chats().at(-1)!;
    expect(last.tools).toEqual(
      expect.arrayContaining(['my_day', 'list_leads', 'get_lead']),
    );
    const seen = last.messages.map((message) => message.text).join('\n');
    expect(seen).toContain('[L1]');
    for (const secret of [
      'Trần Văn Khách',
      '0934111222',
      '111222',
      'Lê Thị Ngoài',
    ])
      expect(seen).not.toContain(secret);
    // CUS-8 / LEAD scope: the FC's list holds only their own lead
    expect(JSON.parse(toolResults(last)[0]).total).toBe(1);

    const reads = (await aiReads()).slice(before);
    expect(reads).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entity: 'lead',
          entity_id: null,
          meta: expect.objectContaining({
            list: 'all',
            count: 1,
            conversationId: id,
          }),
        }),
        expect.objectContaining({ entity: 'lead', entity_id: fcLead }),
      ]),
    );
  });

  it('AI-24: a bad tool input or an unknown token goes back to the model, not to the user', async () => {
    const { id } = await conversation(fc);
    chatScript = (call) => {
      const results = toolResults(call);
      if (results.length === 0)
        return {
          toolCalls: [
            { name: 'get_lead', args: { lead: 'X' } },
            { name: 'get_lead', args: { lead: 'L99' } },
          ],
        };
      return { text: 'Không tìm thấy lead đó.' };
    };
    await ask(fc, id, 'Xem lead L99');
    const [invalid, unknown] = toolResults(chats().at(-1)!);
    expect(invalid).toMatch(/^Invalid input/);
    expect(unknown).toMatch(/^Không tìm thấy/);
  });

  it('AI-23: after 4 tool rounds the model must answer without tools', async () => {
    const { id } = await conversation(fc);
    chatScript = (call) =>
      call.tools
        ? { toolCalls: [{ name: 'list_leads', args: { view: 'overdue' } }] }
        : { text: 'Đây là câu trả lời.' };
    const stream = await ask(fc, id, 'Liệt kê lead quá hạn');
    expect(chats()).toHaveLength(5);
    expect(chats().at(-1)!.tools).toBeNull();
    expect(stream.filter(([event]) => event === 'tool')).toHaveLength(4);
    expect(stream.some(([event]) => event === 'done')).toBe(true);
  });

  it('AI-4, AI-5: a lead screen opens only on a lead the user sees, and its data leads the prompt', async () => {
    await conversation(fc, 'LEAD', umLead, 404);
    const { id } = await conversation(fc, 'LEAD', fcLead);
    // Decided 17/12/2026 (owner): the description took in "Tư vấn" and reaches the AI, names and numbers masked
    await fc
      .patch(`${API}/leads/${fcLead}`)
      .send({ description: 'Trần Văn Khách muốn tích lũy giáo dục, gọi 0934111222 sau 18h' })
      .expect(200);
    const before = (await aiReads()).length;
    await ask(fc, id, 'Tóm tắt lead này');
    const system = chats()[0].messages[0].text;
    expect(system).toContain('The user is looking at lead [L1]');
    expect(system).toContain('"stage"');
    expect(system).toContain('[L1] muốn tích lũy giáo dục, gọi [sđt] sau 18h');
    expect(system).not.toContain('Trần Văn Khách');
    expect(system).not.toContain('0934111222');
    expect((await aiReads()).slice(before)).toEqual([
      expect.objectContaining({ entity: 'lead', entity_id: fcLead }),
    ]);
    const { body } = await fc
      .get(`${API}/ai/conversations`)
      .query({ context: 'LEAD', ref: fcLead })
      .expect(200);
    expect(body.items.map((item: { id: string }) => item.id)).toEqual([id]);
  });

  it('decided 06/12/2026 + PDP-3 (changed 09/12/2026): the care note reaches the AI only for the client’s own agent and the GA director, without names, numbers or health', async () => {
    const clientId = (
      await fc
        .post(`${API}/clients`)
        .send({
          successCode: newClientCode(),
          policyNo: '880000001',
          role: 'PO',
          name: 'Phạm Thị Chăm',
          phone: '0934555666',
          careInfo:
            'Phạm Thị Chăm thích được gọi buổi tối, số khác 0934777888. Đang điều trị tiểu đường.',
        })
        .expect(201)
    ).body.id as string;
    const promptOf = async (agent: Agent) => {
      log.length = 0;
      const { id } = await conversation(agent, 'CLIENT', clientId);
      await ask(agent, id, 'Tóm tắt khách này');
      return chats()[0].messages[0].text;
    };

    const own = await promptOf(fc);
    expect(own).toContain('The user is looking at client [K');
    expect(own).toContain('"careNote"');
    expect(own).toContain('thích được gọi buổi tối');
    for (const secret of [
      'Phạm Thị Chăm',
      '0934777888',
      '0934555666',
      'tiểu đường',
    ])
      expect(own).not.toContain(secret);
    // PDP-3 (changed 09/12/2026): the director sees the care note, so their assistant reads it,
    // still without names, numbers or health
    const director = await promptOf(head);
    expect(director).toContain('"careNote"');
    expect(director).toContain('thích được gọi buổi tối');
    for (const secret of [
      'Phạm Thị Chăm',
      '0934777888',
      '0934555666',
      'tiểu đường',
    ])
      expect(director).not.toContain(secret);
    // Admin sees the client, but not its care note, and neither does their assistant
    const theirs = await promptOf(admin);
    expect(theirs).toContain('The user is looking at client [K');
    expect(theirs).not.toContain('careNote');
    expect(theirs).not.toContain('gọi buổi tối');
  });

  it('decided 04/12/2026: Admin’s assistant reads the whole GA like the director’s, never a real identity', async () => {
    // A lead screen opens on any lead of the GA, as for the director
    const before = (await aiReads()).length;
    const { id } = await conversation(admin, 'LEAD', fcLead);
    chatScript = (call) =>
      toolResults(call).length === 0
        ? { toolCalls: [{ name: 'list_leads', args: { view: 'all' } }] }
        : { text: 'Có 2 lead.' };
    await ask(admin, id, 'Có bao nhiêu lead?');
    const system = chats()[0].messages[0].text;
    expect(system).toContain('The user is looking at lead [L1]');
    expect(system).toContain('runs the GA with the director');
    expect(system).not.toContain('no CRM data');
    const last = chats().at(-1)!;
    expect(last.tools).toEqual(
      expect.arrayContaining(['list_leads', 'get_lead']),
    );
    // The whole GA: the FC's lead and the UM's
    expect(JSON.parse(toolResults(last)[0]).total).toBe(2);
    // AI never receives real identities (PDP), Admin's included
    const seen = last.messages.map((message) => message.text).join('\n');
    for (const secret of [
      'Trần Văn Khách',
      '0934111222',
      'Lê Thị Ngoài',
      '0934333444',
    ])
      expect(seen).not.toContain(secret);
    expect((await aiReads()).slice(before)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ entity: 'lead', entity_id: fcLead }),
        expect.objectContaining({
          entity: 'lead',
          entity_id: null,
          meta: expect.objectContaining({
            list: 'all',
            count: 2,
            conversationId: id,
          }),
        }),
      ]),
    );
  });

  it('decided 30/11/2026: DeepSeek gets neither CRM data nor tools', async () => {
    await head
      .put(`${API}/ai/admin/keys/deepseek`)
      .send({ apiKey: 'sk-deepseek-key-1234' })
      .expect(200);
    await head
      .put(`${API}/ai/admin/settings`)
      .send({
        ...SETTINGS,
        tiers: {
          ...SETTINGS.tiers,
          BALANCED: { provider: 'deepseek', model: 'deepseek-flash' },
        },
      })
      .expect(204);
    const { id } = await conversation(fc, 'LEAD', fcLead);
    await ask(fc, id, 'Lên kế hoạch cho lead này');
    expect(chats()[0].options.provider).toBe('deepseek');
    expect(chats()[0].tools).toBeNull();
    expect(chats()[0].messages[0].text).toContain('no CRM data');
    await head.put(`${API}/ai/admin/settings`).send(SETTINGS).expect(204);
  });

  it('AI-13: a GA over its monthly budget is refused before the stream', async () => {
    const { id } = await conversation(fc);
    await head
      .put(`${API}/ai/admin/settings`)
      .send({ ...SETTINGS, monthlyTokenLimit: 1 })
      .expect(204);
    const { body } = await fc
      .post(`${API}/ai/conversations/${id}/messages`)
      .send({ text: 'Còn hạn mức không?' })
      .expect(429);
    expect(body.error).toBe('ai_budget_exceeded');
    await head.put(`${API}/ai/admin/settings`).send(SETTINGS).expect(204);
  });

  it('a long conversation keeps a pseudonymised summary of its older turns', async () => {
    const { id } = await conversation(fc);
    routerAnswer = 'CHAT';
    for (let turn = 1; turn <= 15; turn++)
      await ask(fc, id, `Câu hỏi số ${turn}, gọi 0912345678 nhé`);
    const {
      rows: [row],
    } = await ownerDb().query<{ summary: string | null }>(
      `SELECT summary FROM ai_conversations WHERE id = $1`,
      [id],
    );
    expect(row.summary).toContain('Tóm tắt');
    const summaryCall = log.find((call) => call.kind === 'summary')!;
    const sent = summaryCall.messages.map((message) => message.text).join('\n');
    expect(sent).toContain('[sđt]');
    expect(sent).not.toContain('0912345678');
    log.length = 0;
    await ask(fc, id, 'Câu cuối');
    expect(chats()[0].messages[0].text).toContain(
      'Summary of the earlier part of this conversation',
    );
  });

  it('decided 30/11/2026: up to three next questions follow an answer, unless the user turns them off', async () => {
    const { id } = await conversation(fc);
    let stream = await ask(fc, id, 'Hôm nay tôi nên làm gì?');
    const last = stream.at(-1)!;
    expect(last[0]).toBe('suggestions');
    expect(last[1].items).toEqual([
      {
        label: 'Soạn tin cho [L1]',
        text: 'Soạn tin Zalo hẹn gặp [L1]',
        task: 'CREATIVE',
      },
      {
        label: 'Kế hoạch ngày mai',
        text: 'Lên kế hoạch ngày mai',
        task: 'PLANNING',
      },
    ]);
    // The fast model sees the pseudonymised question and answer only
    const call = log.find((item) => item.kind === 'suggestions')!;
    expect(call.options.tier).toBe('FAST');
    expect(call.tools).toBeNull();

    // Nothing for a bare chat, nor when the reply is not JSON
    routerAnswer = 'CHAT';
    stream = await ask(fc, id, 'Cảm ơn');
    expect(stream.some(([event]) => event === 'suggestions')).toBe(false);
    routerAnswer = 'PLANNING';
    suggestionsReply = 'không có';
    stream = await ask(fc, id, 'Còn gì nữa?');
    expect(stream.some(([event]) => event === 'suggestions')).toBe(false);

    expect(
      (await fc.get(`${API}/ai/preferences`).expect(200)).body,
    ).toMatchObject({
      suggestions: true,
    });
    await fc
      .put(`${API}/ai/preferences`)
      .send({ suggestions: false })
      .expect(204);
    // Another user's preference is untouched
    expect(
      (await head.get(`${API}/ai/preferences`).expect(200)).body,
    ).toMatchObject({
      suggestions: true,
    });
    log.length = 0;
    suggestionsReply = SUGGESTIONS;
    stream = await ask(fc, id, 'Hôm nay tôi nên làm gì?');
    expect(stream.some(([event]) => event === 'suggestions')).toBe(false);
    expect(log.some((item) => item.kind === 'suggestions')).toBe(false);
    await fc
      .put(`${API}/ai/preferences`)
      .send({ suggestions: true })
      .expect(204);

    const {
      rows: [usage],
    } = await ownerDb().query<{ n: number }>(
      `SELECT count(*)::int AS n FROM ai_usage WHERE feature = 'SUGGESTIONS' AND conversation_id = $1`,
      [id],
    );
    // Two calls were made (one answered with JSON, one without); none while turned off
    expect(usage.n).toBe(2);
  });

  it('decided 30/11/2026: a fast model not cleared for CRM data does not suggest after a CRM answer', async () => {
    await head
      .put(`${API}/ai/admin/keys/deepseek`)
      .send({ apiKey: 'sk-deepseek-key-1234' })
      .expect(200);
    await head
      .put(`${API}/ai/admin/settings`)
      .send({
        ...SETTINGS,
        tiers: {
          ...SETTINGS.tiers,
          FAST: { provider: 'deepseek', model: 'deepseek-flash' },
        },
      })
      .expect(204);
    const { id } = await conversation(fc, 'LEAD', fcLead);
    const stream = await ask(fc, id, 'Lên kế hoạch cho lead này');
    expect(stream.some(([event]) => event === 'suggestions')).toBe(false);
    expect(log.some((item) => item.kind === 'suggestions')).toBe(false);
    await head.put(`${API}/ai/admin/settings`).send(SETTINGS).expect(204);
  });

  it('slice 7b-4: 👍 / 👎 on the user’s own answers only, a reason only with 👎', async () => {
    const { id } = await conversation(fc);
    const stream = await ask(fc, id, 'Hôm nay tôi nên làm gì?');
    const messageId = stream.find(([event]) => event === 'done')![1]
      .id as string;
    const url = `${API}/ai/conversations/${id}/messages/${messageId}/feedback`;
    await fc.put(url).send({ value: 'DOWN', reason: 'TOO_LONG' }).expect(204);
    let body = (await fc.get(`${API}/ai/conversations/${id}`).expect(200)).body;
    expect(body.messages.at(-1)).toMatchObject({
      feedback: 'DOWN',
      feedbackReason: 'TOO_LONG',
    });
    await fc.put(url).send({ value: 'UP', reason: 'WRONG' }).expect(204);
    body = (await fc.get(`${API}/ai/conversations/${id}`).expect(200)).body;
    expect(body.messages.at(-1)).toMatchObject({
      feedback: 'UP',
      feedbackReason: null,
    });
    await fc.put(url).send({ value: null }).expect(204);
    await fc.put(url).send({ value: 'MEH' }).expect(400);
    await fc.put(url).send({ value: 'DOWN', reason: 'free text' }).expect(400);
    // The question is not an answer; someone else cannot rate it
    const question = body.messages.at(-2).id as string;
    await fc
      .put(`${API}/ai/conversations/${id}/messages/${question}/feedback`)
      .send({ value: 'UP' })
      .expect(404);
    await head.put(url).send({ value: 'UP' }).expect(404);
  });
});
