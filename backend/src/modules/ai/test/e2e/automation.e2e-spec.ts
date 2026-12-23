import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AiAutomationJob } from '../../automation/ai-automation.job.js';
import { AiModelFactory } from '../../adapters/ai-chat-model.adapter.js';
import type { ChatModelOptions } from '../../adapters/ai-chat-model.adapter.js';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { ScriptedChatModel } from '../../../../../test/support/scripted-chat-model.js';
import type { SeenCall } from '../../../../../test/support/scripted-chat-model.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
/** A team leader: a FC is not told when the assistant is done (decided 23/12/2026). */
const UM = '00100003';
type Agent = ReturnType<typeof request.agent>;

const log: SeenCall[] = [];
const fakeFactory = {
  create: (options: ChatModelOptions) =>
    new ScriptedChatModel(
      options,
      (call) => {
        if (call.kind === 'suggestions') return { text: '[]' };
        if (call.kind === 'memory') return { text: '{}' };
        return { text: 'Đây là bản soạn sẵn cho bạn.' };
      },
      log,
    ),
};

/** An instant given in Vietnam time (UTC+7). */
const vn = (local: string) => new Date(`${local}+07:00`);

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

/** Slice 7f (decided 30/11/2026, Q-M5, Q-M6): the assistant's own work, switched on per person. */
describe('AI automation (e2e, slice 7f)', () => {
  let app: INestApplication;
  let head: Agent;
  let um: Agent;
  let admin: Agent;
  let automation: AiAutomationJob;

  const as = async (key: string) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(1, key), password: PASSWORD })
      .expect(200);
    return agent;
  };

  const aiNotices = async (agent: Agent) =>
    (
      (await agent.get(`${API}/notifications`).expect(200)).body.items as {
        type: string;
        data: Record<string, string>;
        link: string;
        subject: string | null;
      }[]
    ).filter((item) => item.type === 'AI_AUTOMATION');

  beforeAll(async () => {
    app = await startApp((builder) =>
      builder.overrideProvider(AiModelFactory).useValue(fakeFactory),
    );
    await seedDemoData(app, PASSWORD);
    [head, um, admin] = await Promise.all([as('head'), as('um'), as('admin')]);
    automation = app.get(AiAutomationJob);
    await head
      .put(`${API}/ai/admin/keys/gemini`)
      .send({ apiKey: 'AIzaGoodKey-1234' })
      .expect(200);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('starts off; each person switches their own on; Admin too (decided 04/12/2026)', async () => {
    expect((await um.get(`${API}/ai/automations`).expect(200)).body).toEqual({
      morning: false,
      newLead: false,
      care: false,
      weekly: false,
    });
    await um
      .put(`${API}/ai/automations`)
      .send({ morning: true, newLead: true, weekly: true })
      .expect(204);
    expect((await um.get(`${API}/ai/automations`).expect(200)).body).toEqual({
      morning: true,
      newLead: true,
      care: false,
      weekly: true,
    });
    // Another person's switches are untouched
    expect((await head.get(`${API}/ai/automations`).expect(200)).body.morning).toBe(false);
    // Decided 04/12/2026: Admin's assistant reads the CRM, so it has automations of its own,
    // switched apart from everyone else's; switched off again so the runs below stay the team leader's
    await admin
      .put(`${API}/ai/automations`)
      .send({ morning: true })
      .expect(204);
    expect((await admin.get(`${API}/ai/automations`).expect(200)).body).toEqual({
      morning: true,
      newLead: false,
      care: false,
      weekly: false,
    });
    expect((await um.get(`${API}/ai/automations`).expect(200)).body.care).toBe(false);
    await admin
      .put(`${API}/ai/automations`)
      .send({ morning: false })
      .expect(204);
    // The AI settings stay the director's (ai.manage)
    await admin.put(`${API}/ai/admin/settings`).send(SETTINGS).expect(403);
  });

  it('AI-13: nothing runs while the GA has AI off', async () => {
    await automation.tick(vn('2026-11-30T08:00:00'));
    expect(log).toHaveLength(0);
    expect(await aiNotices(um)).toEqual([]);
  });

  it('the morning brief runs once on a weekday after quiet hours, as a conversation of the person', async () => {
    await head.put(`${API}/ai/admin/settings`).send(SETTINGS).expect(204);
    // NTF-3: still quiet hours
    await automation.tick(vn('2026-12-01T06:00:00'));
    expect(await aiNotices(um)).toEqual([]);

    await automation.tick(vn('2026-12-01T08:00:00'));
    let notices = await aiNotices(um);
    expect(notices).toHaveLength(1);
    expect(notices[0].data.kind).toBe('MORNING');
    const conversationId = /\?ai=([0-9a-f-]+)$/.exec(notices[0].link)?.[1];
    expect(notices[0].link).toBe(`/?ai=${conversationId}`);
    // The person opens it like any conversation of theirs
    const { body } = await um.get(`${API}/ai/conversations/${conversationId}`).expect(200);
    expect(body.messages.map((message: { role: string }) => message.role)).toEqual([
      'USER',
      'ASSISTANT',
    ]);
    // AI-7: nobody else can
    await head.get(`${API}/ai/conversations/${conversationId}`).expect(404);

    // Once a day, however many rounds
    await automation.tick(vn('2026-12-01T08:01:00'));
    notices = await aiNotices(um);
    expect(notices).toHaveLength(1);
    // Only people who switched it on
    expect(await aiNotices(head)).toEqual([]);
  });

  it('a lead just given to the person gets a first message drafted on its page', async () => {
    const leadId = (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: 'Khách Mới Giao',
          phone: '0936000111',
          source: 'Facebook',
          consent: true,
          assignedAgentCode: UM,
        })
        .expect(201)
    ).body.id as string;
    await ownerDb().query(`UPDATE leads SET assigned_at = $2 WHERE id = $1`, [
      leadId,
      vn('2026-12-02T09:50:00'),
    ]);
    log.length = 0;
    await automation.tick(vn('2026-12-02T10:00:00'));
    const notice = (await aiNotices(um)).find((item) => item.data.kind === 'NEW_LEAD')!;
    expect(notice.data.leadId).toBe(leadId);
    expect(notice.subject).toBe('Khách Mới Giao');
    expect(notice.link).toMatch(new RegExp(`^/leads/${leadId}\\?ai=`));
    // The lead's screen data led the prompt, as tokens only (AI-19)
    // The morning brief of that day also ran; this is the new lead's call
    const call = log.find(
      (item) =>
        item.kind === 'chat' && item.messages.at(-1)!.text.includes('vừa được giao'),
    )!;
    expect(call.messages[0].text).toContain('The user is looking at lead [L1]');
    expect(call.messages[0].text).not.toContain('Khách Mới Giao');
    // Not twice
    await automation.tick(vn('2026-12-02T10:01:00'));
    expect(
      (await aiNotices(um)).filter((item) => item.data.kind === 'NEW_LEAD'),
    ).toHaveLength(1);
  });

  it('Friday from 17:00 brings the week in review', async () => {
    await automation.tick(vn('2026-12-04T17:30:00'));
    const kinds = (await aiNotices(um)).map((item) => item.data.kind);
    expect(kinds).toContain('WEEKLY');
  });

  it('switching off stops the work', async () => {
    await um
      .put(`${API}/ai/automations`)
      .send({ morning: false, newLead: false, weekly: false })
      .expect(204);
    const before = (await aiNotices(um)).length;
    await automation.tick(vn('2026-12-07T08:00:00'));
    expect((await aiNotices(um)).length).toBe(before);
  });
});
