import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { logContact } from '../../../../../test/support/contact.js';
import { newClientCode } from '../../../../../test/support/clients.js';
import { connection } from '../../../../../test/support/collections.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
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
  group?: string;
  data: Record<string, string | number>;
  subject: string | null;
  records?: { names: string[]; total: number };
  link: string;
  read: boolean;
};

/**
 * Decided 16/12/2026 (owner, in place of the direct manager only, decided 09/12/2026): an agent's
 * activity reaches every line manager (UM, BM) above them on the agent tree. Decided 23/12/2026: no
 * longer the GA director and Admin. The notice names the leads or clients and opens their list. The
 * demo tree is head > bm > um > fc, with admin right under head.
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
    otherHead = await as('head', 2);
    fcId = (await connection.collection('users').findOne({ email: demoEmail(1, 'fc') }))!._id;
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('decided 16/12/2026: a new lead of a FC is told to every manager above them (team leader, head of department), not the FC; 23/12/2026: nor the director and Admin', async () => {
    leadId = await addLead(people.fc);
    const [notice, ...rest] = await team(people.um);
    expect(rest).toHaveLength(0);
    expect(notice).toMatchObject({
      type: 'TEAM_LEAD',
      data: { kind: 'LEAD_NEW', userId: fcId, count: 1 },
      subject: 'Tư vấn viên 1',
    });
    expect(await team(people.bm)).toMatchObject([
      { type: 'TEAM_LEAD', data: { kind: 'LEAD_NEW', userId: fcId, count: 1 } },
    ]);
    for (const key of ['fc', 'head', 'admin'])
      expect(await team(people[key])).toHaveLength(0);
  });

  it('decided 16/12/2026: the notice names the lead in the app (NTF-4, never the phone) and opens the list of exactly its leads', async () => {
    const [notice] = await team(people.bm);
    expect(notice.records).toEqual({ names: ['Khách Giấu Tên'], total: 1 });
    expect(notice.link).toBe(`/leads?tab=all&notice=${notice.id}`);
    const raw = JSON.stringify(notice);
    expect(raw).not.toContain(String(phone));
    // The ids stay on the server: the list reads them from the notice
    expect(raw).not.toContain(leadId);
    const listed = (await people.bm.get(`${API}/leads`).query({ notice: notice.id }).expect(200))
      .body as { items: { id: string }[]; total: number };
    expect(listed.items.map((item) => item.id)).toEqual([leadId]);
    expect(listed.total).toBe(1);
    // Someone else's notice lists nothing, in this GA or another (TEN-7)
    for (const other of [people.um, otherHead]) {
      const theirs = (await other.get(`${API}/leads`).query({ notice: notice.id }).expect(200)).body;
      expect(theirs.total).toBe(0);
    }
    await people.bm.get(`${API}/leads`).query({ notice: 'not-an-id' }).expect(400);
  });

  it('contacts add up in one unread notice; once read, a new one starts', async () => {
    await readAll(people.um);
    for (let index = 0; index < 3; index++) await call(people.fc, leadId).expect(201);
    const contacts = async () =>
      (await team(people.um)).filter((item) => item.type === 'TEAM_CONTACT');
    expect(await contacts()).toMatchObject([{ data: { kind: 'CONTACT', count: 3 }, read: false }]);
    // LEAD-18: the first call also moved the lead on; that is the same activity, told once
    expect((await team(people.um)).filter((item) => item.data.kind === 'LEAD_STAGE')).toHaveLength(0);
    // Decided 16/12/2026: three calls to one lead name that lead once
    const [contact] = await contacts();
    expect(contact.records).toEqual({ names: ['Khách Giấu Tên'], total: 1 });
    expect(contact.link).toBe(`/leads?tab=all&notice=${contact.id}`);

    await readAll(people.um);
    await call(people.fc, leadId).expect(201);
    expect((await contacts()).map((item) => [item.data.count, item.read])).toEqual([
      [1, false],
      [3, true],
    ]);
  });

  it('decided 22/12/2026: a care entry ("Ghi nhận chăm sóc") is told to every manager above', async () => {
    for (const key of ['um', 'bm']) await readAll(people[key]);
    await people.fc
      .post(`${API}/leads/${leadId}/care`)
      .send({ kind: 'ZALO', result: 'TALKED', next: 'TOMORROW' })
      .expect(201);
    for (const key of ['um', 'bm'])
      expect((await team(people[key])).filter((item) => !item.read)).toMatchObject([
        {
          type: 'TEAM_CONTACT',
          data: { kind: 'CONTACT', userId: fcId, count: 1 },
          records: { total: 1 },
        },
      ]);
    for (const key of ['fc', 'head', 'admin'])
      expect(await team(people[key])).toHaveLength(0);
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
    expect(
      (await team(people.bm)).filter((item) => item.data.day === '2000-01-01'),
    ).toMatchObject([{ data: { count: 5 } }]);
    await connection.collection('notifications').deleteMany({ userId: bm._id });
  });

  it('stage moves add up per stage; a drop is told as a drop, not also as a move', async () => {
    await readAll(people.um);
    const second = await addLead(people.fc);
    await logContact(leadId, second);
    for (const id of [leadId, second])
      await people.fc.patch(`${API}/leads/${id}`).send({ stage: 'MET' }).expect(200);
    await people.fc.patch(`${API}/leads/${second}`).send({ stage: 'PROPOSAL' }).expect(200);
    // Decided 20/12/2026: a dropped lead leaves for the pool, so another one is dropped here
    const third = await addLead(people.fc);
    await people.fc
      .patch(`${API}/leads/${third}`)
      .send({ careStatus: 'DROPPED' })
      .expect(200);
    // Nothing about the stage: no notice
    await people.fc.patch(`${API}/leads/${leadId}`).send({ description: 'Hẹn lại' }).expect(200);
    const unread = (await team(people.um)).filter((item) => !item.read);
    const of = (kind: string, stage?: string) =>
      unread.filter((item) => item.data.kind === kind && item.data.stage === stage);
    expect(of('LEAD_NEW')).toHaveLength(1);
    expect(of('LEAD_STAGE', 'MET')).toMatchObject([{ data: { count: 2 }, records: { total: 2 } }]);
    // Decided 16/12/2026: the notice adding up keeps both leads, and lists them
    const met = of('LEAD_STAGE', 'MET')[0];
    const listed = (await people.um.get(`${API}/leads`).query({ notice: met.id }).expect(200)).body
      .items as { id: string }[];
    expect(listed.map((item) => item.id).toSorted()).toEqual([leadId, second].toSorted());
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
    // Decided 16/12/2026: it opens the client list on that client, for the line as for the director
    const [created] = (await team(people.bm)).filter((item) => item.data.kind === 'CLIENT_NEW');
    expect(created.link).toBe(`/clients?scope=all&notice=${created.id}`);
    expect(created.records).toEqual({ names: ['Khách Giấu Tên'], total: 1 });
    const clients = (await people.bm.get(`${API}/clients`).query({ agents: 'ALL', notice: created.id }).expect(200))
      .body as { items: { id: string }[] };
    expect(clients.items.map((item) => item.id)).toEqual([clientId]);
    await people.fc
      .post(`${API}/clients/${clientId}/policies`)
      .send({ policyNo: '950000002', status: 'Đang hiệu lực' })
      .expect(201);
    expect((await kinds()).map(String).toSorted((a, b) => a.localeCompare(b))).toEqual(['CLIENT_NEW', 'POLICY_NEW']);
  });

  it('decided 22/12/2026: a contact recorded on a client is told to every manager above; a note is not', async () => {
    const clientId = (
      await people.fc
        .post(`${API}/clients`)
        .send({ successCode: newClientCode(), policyNo: '950000003', role: 'PO', name: 'Khách Liên Hệ' })
        .expect(201)
    ).body.id as string;
    await drainOutbox(app);
    const above = ['um', 'bm'];
    for (const key of above) await readAll(people[key]);
    const written = (path: string, body: object) =>
      people.fc.post(`${API}/clients/${clientId}/${path}`).send(body).expect(201);
    await written('notes', { body: 'Chuyện riêng của khách' });
    for (const key of above)
      expect((await team(people[key])).filter((item) => !item.read)).toHaveLength(0);
    for (const type of ['CALL', 'ZALO'])
      await written('activities', { type, note: 'Chuyện riêng của khách' });
    for (const key of above) {
      const unread = (await team(people[key])).filter((item) => !item.read);
      expect(unread).toMatchObject([
        {
          type: 'TEAM_CLIENT',
          data: { kind: 'CLIENT_CONTACT', userId: fcId, count: 2 },
          records: { names: ['Khách Liên Hệ'], total: 1 },
          link: `/clients?scope=all&notice=${unread[0].id}`,
        },
      ]);
      // NTF-4: what was written stays on the client
      expect(JSON.stringify(unread)).not.toContain('Chuyện riêng');
    }
    for (const agent of [people.fc, people.head, people.admin, otherHead])
      expect(await team(agent)).toHaveLength(0);
  });

  it('a change that is refused tells nobody', async () => {
    const before = await team(people.um);
    await people.fc.patch(`${API}/leads/${leadId}`).send({ stage: 'NEW' }).expect(400);
    // The contacts are the assignee's own record (decided 29/11/2026)
    await call(people.um, leadId).expect(403);
    expect(await team(people.um)).toEqual(before);
  });

  it('the team leader is told to the head of department; nobody is told of the director, Admin or a head of department right under the director (23/12/2026)', async () => {
    for (const key of ['head', 'admin', 'bm']) await readAll(people[key]);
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
    // The head is also the direct manager of bm and admin, but watches the GA
    expect(await who('head')).toEqual([]);
    expect(await who('admin')).toEqual([]);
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

  it('NTF-2: the morning count of overdue leads covers the line on the tree, and opens the overdue leads (decided 16/12/2026)', async () => {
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
    expect(um!.link).toBe('/leads?tab=overdue');
    expect(head!.link).toBe('/leads?tab=overdue');
    expect(await overdue('fc')).toBeUndefined();
  });

  it('AGT-5: after the tree changes, the new managers above hear and the old one does not', async () => {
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

  it('NTF-5: a manager whose account is disabled gets nothing, and nobody hears in their place', async () => {
    const bm = await connection.collection('users').findOne({ email: demoEmail(1, 'bm') });
    await people.head.post(`${API}/users/${bm!._id}/disable`).expect(204);
    await readAll(people.head);
    const stored = () => connection.collection('notifications').find({ userId: bm!._id }).toArray();
    const before = (await stored()).length;
    await addLead(people.fc);
    expect(await stored()).toHaveLength(before);
    expect(await team(people.head)).toHaveLength(0);
  });

  it('decided 16/12/2026: each notice has its group; the list filters by group and counts the unread of each', async () => {
    const page = (query: Record<string, string>) =>
      people.head.get(`${API}/notifications`).query({ pageSize: '50', ...query });
    const all = (await page({}).expect(200)).body as {
      items: (Item & { group: string })[];
      unreadByGroup: Record<string, number>;
    };
    expect(
      all.items.filter((item) => /^TEAM_/.test(item.type)).every((item) => item.group === 'team'),
    ).toBe(true);
    const team = (await page({ group: 'team' }).expect(200)).body.items as (Item & { group: string })[];
    expect(team.length).toBeGreaterThan(0);
    expect(team.every((item) => item.group === 'team')).toBe(true);
    for (const group of ['sales', 'work', 'team', 'review', 'comms'])
      expect((await page({ group, unreadOnly: 'true' }).expect(200)).body.total).toBe(
        all.unreadByGroup[group],
      );
    await page({ group: 'everything' }).expect(400);
  });

  it('decided 23/12/2026: an update sent to the director before that day leaves their list and counts', async () => {
    const head = (await connection.collection('users').findOne({ email: demoEmail(1, 'head') }))!;
    const read = async () =>
      (await people.head.get(`${API}/notifications`).expect(200)).body as {
        total: number;
        unread: number;
        unreadByGroup: Record<string, number>;
      };
    const before = await read();
    await ownerDb().query(
      `INSERT INTO notifications (id, tenant_id, user_id, type, data, link)
         VALUES (uuidv7(), $1, $2, 'TEAM_LEAD', '{"kind":"LEAD_NEW","count":1}', '/leads')`,
      [head.tenantId, head._id],
    );
    const after = await read();
    expect([after.total, after.unread, after.unreadByGroup]).toEqual([
      before.total,
      before.unread,
      before.unreadByGroup,
    ]);
    expect((await people.head.get(`${API}/notifications/unread`).expect(200)).body.unread).toBe(before.unread);
  });

  it('TEN-7: GA-2 hears nothing of GA-1', async () => {
    expect(await team(otherHead)).toHaveLength(0);
  });
});
