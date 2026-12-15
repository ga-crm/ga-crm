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
 * Decided 15/12/2026 (owner): an agent's comment on a lead or a client reaches the GA director,
 * Admin and the agent's direct manager, one notice per comment, and nobody can turn it off. The demo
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

  it("a FC's comment on a lead reaches the director, Admin and the team leader, naming the author and the lead", async () => {
    // The director turns the event off: it stays on, since nobody may turn it off
    await people.head
      .put(`${API}/notifications/prefs`)
      .send({ items: [{ type: 'TEAM_COMMENT', inApp: false }] })
      .expect((response) => expect([200, 204]).toContain(response.status));
    await people.fc.post(`${API}/leads/${leadId}/comments`).send({ body: 'Khách hẹn gọi lại tuần sau' }).expect(201);
    for (const key of ['head', 'admin', 'um'])
      expect(await comments(people[key])).toMatchObject([
        {
          data: { leadId, authorId: await userId('fc') },
          subject: 'Lead Góp Ý',
          author: 'Tư vấn viên 1',
          link: `/leads/${leadId}?tab=comments`,
        },
      ]);
    // Only the direct manager on the tree, never the author; TEN-7: never another GA
    for (const agent of [people.bm, people.fc, otherHead]) expect(await comments(agent)).toHaveLength(0);
  });

  it('a comment on a client tells the same people, one notice per comment', async () => {
    await people.fc.post(`${API}/clients/${clientId}/comments`).send({ body: 'Đã gửi bảng minh họa' }).expect(201);
    for (const key of ['head', 'admin', 'um']) {
      const items = await comments(people[key]);
      expect(items).toHaveLength(2);
      expect(items[0]).toMatchObject({ data: { clientId }, subject: 'Khách Góp Ý', link: `/clients/${clientId}?tab=comments` });
    }
  });

  it('someone already told by the comment (mentioned) hears it once', async () => {
    const before = (await comments(people.um)).length;
    await people.fc
      .post(`${API}/leads/${leadId}/comments`)
      .send({ body: 'Nhờ anh xem giúp', mentions: [await userId('um')] })
      .expect(201);
    expect(await comments(people.um)).toHaveLength(before);
    expect((await comments(people.head)).length).toBe(before + 1);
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
