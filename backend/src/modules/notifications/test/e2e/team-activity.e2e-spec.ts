import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { newClientCode } from '../../../../../test/support/clients.js';
import { connection } from '../../../../../test/support/collections.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import { RemindersJob } from '../../../work/work.api.js';
import { NotificationsService } from '../../notifications.api.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const BM = '00100002';
type Agent = ReturnType<typeof request.agent>;
type Item = {
  id: string;
  type: string;
  data: Record<string, string | number>;
  subject: string | null;
  link: string;
  read: boolean;
};

/**
 * Decided 09/12/2026: an agent's activity reaches their direct manager on the agent tree, and the
 * GA director and Admin, who hear of everyone. The demo tree is head > bm > um > fc, with admin
 * right under head.
 */
describe('Team activity for managers (e2e)', () => {
  let app: INestApplication;
  const people: Record<string, Agent> = {};
  let otherHead: Agent;
  let fcId: string;
  let leadId: string;
  let phone = 935_000_000;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const team = async (agent: Agent): Promise<Item[]> => {
    await drainOutbox(app);
    const { items } = (
      await agent.get(`${API}/notifications`).query({ pageSize: '50' }).expect(200)
    ).body as { items: Item[] };
    return items.filter((item) => /^TEAM_(CONTACT|LEAD|CLIENT)$/.test(item.type));
  };
  const addLead = async (agent: Agent, fields: Record<string, unknown> = {}) =>
    (
      await agent
        .post(`${API}/leads`)
        .send({
          fullName: 'Khách Giấu Tên',
          phone: `0${(phone += 1)}`,
          source: 'Facebook',
          ...fields,
        })
        .expect(201)
    ).body.id as string;
  const call = (agent: Agent, id: string) =>
    agent.post(`${API}/leads/${id}/activities`).send({ type: 'CALL', note: 'Đã gọi' });
  const readAll = (agent: Agent) =>
    agent.post(`${API}/notifications/read`).send({ all: true }).expect(204);

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    for (const key of ['head', 'admin', 'bm', 'um', 'fc']) people[key] = await as(key);
    // Decided 10/12/2026: a lost reason comes from the GA's list, which the director keeps
    await people.head.post(`${API}/lead-options/bulk`).send({ kind: 'lost_reason', labels: ['Đã mua bên khác', 'Hết nhu cầu', 'Không liên lạc được', 'Không đủ tài chính', 'Không còn nhu cầu'] }).expect(201);
    otherHead = await as('head', 2);
    fcId = (await connection.collection('users').findOne({ email: demoEmail(1, 'fc') }))!._id;
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('AGT-3: a new lead of a FC is told to the team leader, the director and Admin, not the head of department or the FC', async () => {
    leadId = await addLead(people.fc);
    const [notice, ...rest] = await team(people.um);
    expect(rest).toHaveLength(0);
    expect(notice).toMatchObject({
      type: 'TEAM_LEAD',
      data: { kind: 'LEAD_NEW', userId: fcId, count: 1 },
      subject: 'Tư vấn viên 1',
    });
    for (const key of ['head', 'admin'])
      expect(await team(people[key])).toMatchObject([
        { type: 'TEAM_LEAD', data: { kind: 'LEAD_NEW', userId: fcId, count: 1 } },
      ]);
    for (const key of ['fc', 'bm']) expect(await team(people[key])).toHaveLength(0);
  });

  it('NTF-4 and 27/11/2026: the notice holds neither the customer nor a link to them', async () => {
    const raw = JSON.stringify(await team(people.um));
    expect(raw).not.toContain('Khách Giấu Tên');
    expect(raw).not.toContain(String(phone));
    expect(raw).not.toContain(leadId);
    // Decided 15/12/2026: the manager opens the lead from the list instead
    await people.um.get(`${API}/leads/${leadId}`).expect(200);
  });

  it('contacts add up in one unread notice; once read, a new one starts', async () => {
    await readAll(people.um);
    for (let index = 0; index < 3; index++) await call(people.fc, leadId).expect(201);
    const contacts = async () =>
      (await team(people.um)).filter((item) => item.type === 'TEAM_CONTACT');
    expect(await contacts()).toMatchObject([{ data: { kind: 'CONTACT', count: 3 }, read: false }]);
    // LEAD-18: the first call also moved the lead on; that is the same activity, told once
    expect((await team(people.um)).filter((item) => item.data.kind === 'LEAD_STAGE')).toHaveLength(0);
    // The report's figures, not the list behind them (`cell`), which names customers
    expect((await contacts())[0].link).toMatch(
      /^\/reports\?report=activities&from=(\d{4}-\d{2}-\d{2})&to=\1$/,
    );

    await readAll(people.um);
    await call(people.fc, leadId).expect(201);
    expect((await contacts()).map((item) => [item.data.count, item.read])).toEqual([
      [1, false],
      [3, true],
    ]);
  });

  it('two jobs at once still make one notice', async () => {
    const bm = (await connection.collection('users').findOne({ email: demoEmail(1, 'bm') }))!;
    const notice = {
      type: 'TEAM_CONTACT' as const,
      data: { kind: 'CONTACT', userId: fcId, day: '2000-01-01', count: 1 },
      link: '/reports',
      adds: true,
    };
    const notifications = app.get(NotificationsService);
    await Promise.all(
      Array.from({ length: 5 }, () =>
        notifications.notify({ tenantId: bm.tenantId }, [bm._id], notice),
      ),
    );
    expect(await team(people.bm)).toMatchObject([{ data: { count: 5 } }]);
    await connection.collection('notifications').deleteMany({ userId: bm._id });
  });

  it('stage moves add up per stage; a drop is told as a drop, not also as a move', async () => {
    await readAll(people.um);
    const second = await addLead(people.fc);
    for (const id of [leadId, second])
      await people.fc.patch(`${API}/leads/${id}`).send({ stage: 'MET' }).expect(200);
    await people.fc.patch(`${API}/leads/${second}`).send({ stage: 'PROPOSAL' }).expect(200);
    await people.fc
      .patch(`${API}/leads/${second}`)
      .send({ careStatus: 'DROPPED', lostReason: 'Không đủ tài chính' })
      .expect(200);
    // Nothing about the stage: no notice
    await people.fc.patch(`${API}/leads/${leadId}`).send({ progressNote: 'Hẹn lại' }).expect(200);
    const unread = (await team(people.um)).filter((item) => !item.read);
    const of = (kind: string, stage?: string) =>
      unread.filter((item) => item.data.kind === kind && item.data.stage === stage);
    expect(of('LEAD_NEW')).toHaveLength(1);
    expect(of('LEAD_STAGE', 'MET')).toMatchObject([{ data: { count: 2 } }]);
    expect(of('LEAD_STAGE', 'PROPOSAL')).toMatchObject([{ data: { count: 1 } }]);
    expect(of('LEAD_DROPPED')).toMatchObject([{ data: { count: 1 } }]);
    expect(unread).toHaveLength(4);
  });

  it('a new client is one notice although it starts a policy; a policy added later is another', async () => {
    await readAll(people.um);
    const clientId = (
      await people.fc
        .post(`${API}/clients`)
        .send({
          successCode: newClientCode(),
          policyNo: '950000001',
          role: 'PO',
          name: 'Khách Giấu Tên',
        })
        .expect(201)
    ).body.id as string;
    const kinds = async () =>
      (await team(people.um)).filter((item) => !item.read).map((item) => item.data.kind);
    expect(await kinds()).toEqual(['CLIENT_NEW']);
    await people.fc
      .post(`${API}/clients/${clientId}/policies`)
      .send({ policyNo: '950000002', status: 'Đang hiệu lực' })
      .expect(201);
    expect((await kinds()).map(String).toSorted((a, b) => a.localeCompare(b))).toEqual(['CLIENT_NEW', 'POLICY_NEW']);
  });

  it('a change that is refused tells nobody', async () => {
    const before = await team(people.um);
    await people.fc.patch(`${API}/leads/${leadId}`).send({ stage: 'NEW' }).expect(400);
    // The contacts are the assignee's own record (decided 29/11/2026)
    await call(people.um, leadId).expect(403);
    expect(await team(people.um)).toEqual(before);
  });

  it('the team leader is told to the head of department; the director and Admin hear of every level, once each, and never of themselves', async () => {
    for (const key of ['head', 'admin']) await readAll(people[key]);
    await addLead(people.um);
    await addLead(people.bm);
    await addLead(people.admin, { assignedAgentCode: FC });
    await addLead(people.head, { assignedAgentCode: FC });
    const who = async (key: string) =>
      (await team(people[key]))
        .filter((item) => !item.read)
        .map((item) => `${item.subject}: ${item.data.count}`)
        .toSorted((a, b) => a.localeCompare(b));
    expect(await who('bm')).toEqual(['Trưởng nhóm 1: 1']);
    // The head is both the direct manager of bm and admin and the director: still one each
    expect(await who('head')).toEqual(['Quản trị viên 1: 1', 'Trưởng ban 1: 1', 'Trưởng nhóm 1: 1']);
    expect(await who('admin')).toEqual(['Giám đốc GA 1: 1', 'Trưởng ban 1: 1', 'Trưởng nhóm 1: 1']);
  });

  it('NTF-3: the manager turns one group off and keeps the others', async () => {
    await readAll(people.um);
    await people.um
      .put(`${API}/notifications/prefs`)
      .send({ items: [{ type: 'TEAM_CONTACT', inApp: false }] })
      .expect(204);
    await call(people.fc, leadId).expect(201);
    await addLead(people.fc);
    expect((await team(people.um)).filter((item) => !item.read).map((item) => item.type)).toEqual([
      'TEAM_LEAD',
    ]);
  });

  it('NTF-2: the morning count of overdue leads covers the line on the tree, and opens the report', async () => {
    await addLead(people.head, { assignedAgentCode: FC });
    const morning = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    await app.get(RemindersJob).tick(new Date(`${morning}T08:00:00+07:00`));
    const overdue = async (key: string) =>
      (
        (await people[key].get(`${API}/notifications`).query({ pageSize: '50' }).expect(200)).body
          .items as Item[]
      ).find((item) => item.type === 'TEAM_OVERDUE');
    const [um, head] = [await overdue('um'), await overdue('head')];
    // The um has one uncalled lead of their own; the fc has more
    expect(Number(um!.data.count)).toBeGreaterThan(1);
    expect(um!.link).toMatch(/^\/reports\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/);
    expect(head!.link).toBe('/leads?tab=overdue');
    expect(await overdue('fc')).toBeUndefined();
  });

  it('AGT-5: after the tree changes, the new direct manager hears and the old one does not', async () => {
    await readAll(people.um);
    await readAll(people.bm);
    await people.head
      .patch(`${API}/agents/${FC}/manager`)
      .send({ managerCode: BM })
      .expect((response) => expect(response.status).toBeLessThan(300));
    await addLead(people.fc);
    expect((await team(people.um)).filter((item) => !item.read)).toHaveLength(0);
    expect((await team(people.bm)).filter((item) => !item.read)).toMatchObject([
      { subject: 'Tư vấn viên 1', data: { kind: 'LEAD_NEW', count: 1 } },
    ]);
  });

  it('NTF-5: a manager whose account is disabled gets nothing; the director still hears', async () => {
    const bm = await connection.collection('users').findOne({ email: demoEmail(1, 'bm') });
    await people.head.post(`${API}/users/${bm!._id}/disable`).expect(204);
    await readAll(people.head);
    const stored = () => connection.collection('notifications').find({ userId: bm!._id }).toArray();
    const before = (await stored()).length;
    await addLead(people.fc);
    expect(await stored()).toHaveLength(before);
    expect((await team(people.head)).filter((item) => !item.read)).toMatchObject([
      { subject: 'Tư vấn viên 1', data: { kind: 'LEAD_NEW', count: 1 } },
    ]);
  });

  it('TEN-7: GA-2 hears nothing of GA-1', async () => {
    expect(await team(otherHead)).toHaveLength(0);
  });
});
