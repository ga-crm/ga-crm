import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { newClientCode } from '../../../../../test/support/clients.js';
import { connection } from '../../../../../test/support/collections.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;
type Item = {
  type: string;
  data: Record<string, string | number>;
  subject: string | null;
  author: string | null;
  link: string;
};

/**
 * Decided 15/12/2026 (owner): an agent's comment on a lead or a client reaches the managers above
 * the agent, one notice per comment, and nobody can turn it off. Decided 23/12/2026: the GA director
 * and Admin hear what a UM or BM writes on someone else's customer, not what a FC writes. The demo
 * tree is head > bm > um > fc, with admin right under head.
 */
describe('Comments told to the director, Admin and the manager (e2e)', () => {
  let app: INestApplication;
  const people: Record<string, Agent> = {};
  let otherHead: Agent;
  let leadId: string;
  let clientId: string;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const comments = async (agent: Agent): Promise<Item[]> => {
    await drainOutbox(app);
    const { items } = (
      await agent.get(`${API}/notifications`).query({ pageSize: '50' }).expect(200)
    ).body as { items: Item[] };
    return items.filter((item) => item.type === 'TEAM_COMMENT');
  };
  const userId = async (key: string) =>
    (await connection.collection('users').findOne({ email: demoEmail(1, key) }))!._id.toString();

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    for (const key of ['head', 'admin', 'bm', 'um', 'fc']) people[key] = await as(key);
    otherHead = await as('head', 2);
    leadId = (
      await people.head
        .post(`${API}/leads`)
        .send({ fullName: 'Lead Góp Ý', phone: '0936000001', source: 'Facebook', consent: true, assignedAgentCode: FC })
        .expect(201)
    ).body.id;
    clientId = (
      await people.fc
        .post(`${API}/clients`)
        .send({ successCode: newClientCode(), policyNo: '960000001', role: 'PO', name: 'Khách Góp Ý' })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it("a FC's comment on a lead reaches every manager above (decided 16/12/2026), naming the author and the lead, not the director and Admin (23/12/2026)", async () => {
    // The team leader turns the event off: it stays on, since nobody may turn it off
    await people.um
      .put(`${API}/notifications/prefs`)
      .send({ items: [{ type: 'TEAM_COMMENT', inApp: false }] })
      .expect((response) => expect([200, 204]).toContain(response.status));
    await people.fc.post(`${API}/leads/${leadId}/comments`).send({ body: 'Khách hẹn gọi lại tuần sau' }).expect(201);
    for (const key of ['um', 'bm'])
      expect(await comments(people[key])).toMatchObject([
        {
          data: { leadId, authorId: await userId('fc') },
          subject: 'Lead Góp Ý',
          author: 'Tư vấn viên 1',
          link: `/leads/${leadId}?tab=comments`,
        },
      ]);
    // Never the author; TEN-7: never another GA
    for (const agent of [people.fc, people.head, people.admin, otherHead]) expect(await comments(agent)).toHaveLength(0);
  });

  it('a comment on a client tells the same people, one notice per comment', async () => {
    await people.fc.post(`${API}/clients/${clientId}/comments`).send({ body: 'Đã gửi bảng minh họa' }).expect(201);
    for (const key of ['um', 'bm']) {
      const items = await comments(people[key]);
      expect(items).toHaveLength(2);
      expect(items[0]).toMatchObject({ data: { clientId }, subject: 'Khách Góp Ý', link: `/clients/${clientId}?tab=comments` });
    }
  });

  it("decided 23/12/2026: a team leader's comment on a FC's lead or client reaches the director, Admin and the head of department", async () => {
    const watching = ['head', 'admin', 'bm'];
    const before = await Promise.all(watching.map(async (key) => (await comments(people[key])).length));
    await people.um.post(`${API}/leads/${leadId}/comments`).send({ body: 'Nên hẹn gặp sớm' }).expect(201);
    await people.um.post(`${API}/clients/${clientId}/comments`).send({ body: 'Nhắc khách đóng phí' }).expect(201);
    const author = await userId('um');
    for (const [index, key] of watching.entries()) {
      const items = await comments(people[key]);
      expect(items).toHaveLength(before[index] + 2);
      expect(items.slice(0, 2)).toMatchObject([
        { data: { clientId, authorId: author }, subject: 'Khách Góp Ý', author: 'Trưởng nhóm 1' },
        { data: { leadId, authorId: author }, subject: 'Lead Góp Ý', author: 'Trưởng nhóm 1' },
      ]);
    }
  });

  it("a team leader's comment on their own lead reaches the head of department only", async () => {
    const own = (
      await people.um
        .post(`${API}/leads`)
        .send({ fullName: 'Lead Của Trưởng Nhóm', phone: '0936000002', source: 'Facebook' })
        .expect(201)
    ).body.id as string;
    const [head, bm] = [(await comments(people.head)).length, (await comments(people.bm)).length];
    await people.um.post(`${API}/leads/${own}/comments`).send({ body: 'Tự nhắc mình' }).expect(201);
    expect(await comments(people.head)).toHaveLength(head);
    expect(await comments(people.bm)).toHaveLength(bm + 1);
  });

  it('someone already told by the comment (mentioned) hears it once', async () => {
    const [before, above] = [(await comments(people.um)).length, (await comments(people.bm)).length];
    await people.fc
      .post(`${API}/leads/${leadId}/comments`)
      .send({ body: 'Nhờ anh xem giúp', mentions: [await userId('um')] })
      .expect(201);
    expect(await comments(people.um)).toHaveLength(before);
    expect(await comments(people.bm)).toHaveLength(above + 1);
  });

  it('a comment by the director tells nobody more', async () => {
    const before = (await comments(people.admin)).length;
    await people.head.post(`${API}/leads/${leadId}/comments`).send({ body: 'Theo sát khách này' }).expect(201);
    expect(await comments(people.admin)).toHaveLength(before);
  });

  it('R2 counts each agent\'s comments in their own column, apart from the total, with the list behind it', async () => {
    const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
    const report = (
      await people.head.get(`${API}/reports/activities`).query({ from: today, to: today }).expect(200)
    ).body as { rows: { agentCode: string | null; kind: string; values: Record<string, number> }[] };
    const fcRow = report.rows.find((row) => row.kind === 'agent' && row.agentCode === FC)!;
    expect(fcRow.values.COMMENT).toBe(3);
    // Decided 15/12/2026: per Vietnam day too, for the heatmap
    expect(fcRow.values[`commentDay:${today}`]).toBe(3);
    expect(fcRow.values.total ?? 0).toBe(0);
    const details = (
      await people.head
        .get(`${API}/reports/activities/details`)
        .query({ from: today, to: today, agents: FC, type: 'COMMENT' })
        .expect(200)
    ).body as { total: number; items: { type: string; leadId: string | null; text: string | null }[] };
    expect(details.total).toBe(3);
    expect(details.items.every((item) => item.type === 'COMMENT')).toBe(true);
    expect(details.items.map((item) => item.text)).toContain('Khách hẹn gọi lại tuần sau');
  });
});
