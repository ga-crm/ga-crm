import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const BM = '00100002';
const UM = '00100003';
const FC = '00100004';
/** A FC under the BM, outside the UM's line. */
const PEER = '00100093';
type Agent = ReturnType<typeof request.agent>;
interface Row {
  key: string;
  depth: number;
  groupKind: string | null;
  values: Record<string, number>;
}

const TODAY = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

/** Chapter 13: R1, R2 and R8 in the agent-tree layout (slice 6a). */
describe('Reports (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let um: Agent;
  let admin: Agent;
  let head2: Agent;
  const leadIds: string[] = [];

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const report = async (agent: Agent, name: string) =>
    (
      await agent
        .get(`${API}/reports/${name}`)
        .query({ from: TODAY, to: TODAY })
        .expect(200)
    ).body as { rows: Row[]; total: Record<string, number> };
  const row = (rows: Row[], key: string) =>
    rows.find((item) => item.key === key)?.values ?? {};

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, um, admin, head2] = await Promise.all([
      as('head'),
      as('fc'),
      as('um'),
      as('admin'),
      as('head', 2),
    ]);
    await head
      .post(`${API}/agents`)
      .send({
        agentCode: PEER,
        name: 'FC Nhánh Khác',
        rank: 'FC',
        status: 'Đang hoạt động',
        startDate: '2024-01-01',
        managerCode: BM,
      })
      .expect(201);
    for (const [phone, agentCode] of [
      ['0911000001', FC],
      ['0911000002', FC],
      ['0911000003', UM],
      ['0911000004', PEER],
      ['0911000005', undefined],
    ])
      leadIds.push(
        (
          await head
            .post(`${API}/leads`)
            .send({
              fullName: `Lead ${phone}`,
              phone,
              source: 'Facebook',
              consent: true,
              ...(agentCode && { assignedAgentCode: agentCode }),
            })
            .expect(201)
        ).body.id,
      );
    // A timed CRM contact, and an interest that counts as an opportunity
    await fc
      .post(`${API}/leads/${leadIds[0]}/activities`)
      .send({ type: 'CALL', note: 'Gọi lần đầu' })
      .expect(201);
    await fc
      .patch(`${API}/leads/${leadIds[0]}`)
      .send({ interest: 'LIFE', careStatus: 'LOW_POTENTIAL' })
      .expect(200);
    // An untouched lead given out three days ago is overdue (LEAD-29)
    await connection
      .collection('leads')
      .updateOne(
        { _id: leadIds[1] },
        { $set: { assignedAt: new Date(Date.now() - 3 * 86_400_000) } },
      );
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('test 33 + R2: CRM and Success activities, one person once a day per type; Success drafts left out', async () => {
    const tenant = await connection
      .collection('tenants')
      .findOne({ gaCode: 'GA-HN' });
    const base = {
      tenantId: tenant!._id,
      agentCode: FC,
      startedAt: new Date(),
      activityDate: TODAY,
    };
    await connection.collection('successActivities').insertMany([
      // The same call the CRM already has
      {
        ...base,
        activityId: 'S1',
        activityType: 'CALL',
        status: 'approved',
        phoneKey: '0911***001',
      },
      {
        ...base,
        activityId: 'S2',
        activityType: 'MEETING',
        status: 'approved',
        phoneKey: '0911***001',
      },
      { ...base, activityId: 'S3', activityType: 'COACHING', status: 'draft' },
      {
        ...base,
        activityId: 'S4',
        activityType: 'CALL',
        callType: 'zalo',
        customerName: 'Chị Lan',
        status: 'locked',
      },
    ]);
    const { rows } = await report(fc, 'activities');
    const values = row(rows, `agent:${FC}`);
    expect(values).toMatchObject({
      CALL: 1,
      MEETING: 1,
      ZALO: 1,
      total: 3,
      fromCrm: 1,
      fromSuccess: 2,
    });
    // Decided 15/12/2026: the same activities per Vietnam day, for the heatmap, add up to the total
    expect(
      Object.entries(values)
        .filter(([key]) => key.startsWith('day:'))
        .reduce((sum, [, n]) => sum + n, 0),
    ).toBe(3);
  });

  it('R2, decided 26/11/2026: the activities behind a number, each counted or not and why; Success data as of', async () => {
    type Item = {
      type: string;
      source: string;
      ref: string;
      status: string | null;
      counted: boolean;
      excluded: string | null;
      leadId: string | null;
      person: string | null;
    };
    const details = async (agent: Agent, query: Record<string, string>) =>
      (
        await agent
          .get(`${API}/reports/activities/details`)
          .query({ from: TODAY, to: TODAY, ...query })
          .expect(200)
      ).body as { items: Item[]; total: number; counted: number };

    // Every activity of the FC: the counted ones are exactly the report's total
    const all = await details(head, { agents: FC });
    expect(all.counted).toBe(3);
    const byRef = new Map(all.items.map((item) => [item.ref, item]));
    expect(byRef.get('S1')).toMatchObject({
      type: 'CALL',
      source: 'SUCCESS',
      counted: false,
      excluded: 'duplicate',
    });
    expect(byRef.get('S3')).toMatchObject({
      type: 'COACHING',
      status: 'draft',
      counted: false,
      excluded: 'status',
    });
    expect(byRef.get('S4')).toMatchObject({ type: 'ZALO', counted: true });
    // The CRM call opens its lead
    expect(all.items.find((item) => item.source === 'CRM')).toMatchObject({
      type: 'CALL',
      counted: true,
      leadId: leadIds[0],
      person: 'Lead 0911000001',
    });

    // One column, one source, a team's agents
    expect(
      (await details(head, { agents: FC, type: 'ZALO' })).items.map(
        (item) => item.ref,
      ),
    ).toEqual(['S4']);
    expect(
      (await details(head, { agents: `${UM},${FC}`, source: 'SUCCESS' })).items,
    ).toHaveLength(4);

    // Decided 27/11/2026: Admin has a client book, so they see the same people as the director
    // (CUS-16 hides them only from someone without one)
    const forAdmin = await details(admin, { agents: FC });
    expect(forAdmin.items.map((item) => [item.ref, item.person])).toEqual(
      all.items.map((item) => [item.ref, item.person]),
    );
    expect(forAdmin.items.find((item) => item.ref === 'S4')?.person).toBe(
      'Chị Lan',
    );

    // Decided 29/11/2026: a lead's notes are its assignee's own; the director, Admin and the agent
    // read the text, a line manager sees the contact without it
    const crmText = (items: Item[]) =>
      (
        items.find((item) => item.source === 'CRM') as Item & {
          text: string | null;
        }
      )?.text;
    expect(crmText(all.items)).toBe('Gọi lần đầu');
    expect(crmText(forAdmin.items)).toBe('Gọi lần đầu');
    expect(crmText((await details(fc, { agents: FC })).items)).toBe(
      'Gọi lần đầu',
    );
    const forManager = (await details(um, { agents: FC })).items;
    expect(forManager.some((item) => item.source === 'CRM')).toBe(true);
    expect(crmText(forManager)).toBeNull();

    // RPT-3: a FC opens only their own row; another GA sees nothing of GA-1
    expect((await details(fc, { agents: FC })).counted).toBe(3);
    expect((await details(fc, { agents: UM })).items).toEqual([]);
    expect((await details(head2, { agents: FC })).items).toEqual([]);
    await head
      .get(`${API}/reports/activities/details`)
      .query({ agents: 'abc' })
      .expect(400);

    // How far the Success data goes, shown with the report
    const body = (
      await head
        .get(`${API}/reports/activities`)
        .query({ from: TODAY, to: TODAY })
        .expect(200)
    ).body;
    expect(body.successAsOf.lastActivityDate).toBe(TODAY);
  });

  it('R2, decided 16/12/2026: an agent\'s own notes count in "Tiến độ tư vấn", apart from the total', async () => {
    const before = row((await report(head, 'activities')).rows, `agent:${FC}`);
    // Admin writes the first note for the agent: it is not the agent's work
    const { id } = (
      await admin
        .post(`${API}/leads`)
        .send({ fullName: 'Lead ghi chú', phone: '0911000009', source: 'Facebook', consent: true, assignedAgentCode: FC, note: 'Ghi chú ban đầu' })
        .expect(201)
    ).body as { id: string };
    await fc.post(`${API}/leads/${id}/notes`).send({ body: 'Khách hẹn gọi lại' }).expect(201);
    await fc.post(`${API}/leads/${leadIds[0]}/notes`).send({ body: 'Đã gửi bảng minh họa' }).expect(201);

    const after = row((await report(head, 'activities')).rows, `agent:${FC}`);
    expect(after.NOTE).toBe((before.NOTE ?? 0) + 2);
    expect(after[`noteDay:${TODAY}`]).toBe(after.NOTE);
    expect(after.total).toBe(before.total);

    const details = async (agent: Agent) =>
      (
        await agent
          .get(`${API}/reports/activities/details`)
          .query({ from: TODAY, to: TODAY, agents: FC, type: 'NOTE' })
          .expect(200)
      ).body as { items: { type: string; leadId: string; text: string | null }[] };
    const byHead = await details(head);
    expect(byHead.items.map((item) => item.text).sort()).toEqual(['Khách hẹn gọi lại', 'Đã gửi bảng minh họa']);
    expect(byHead.items.every((item) => item.type === 'NOTE')).toBe(true);
    // Decided 29/11/2026: a lead's notes are its assignee's; the line manager sees that one was written
    const byUm = await details(um);
    expect(byUm.items).toHaveLength(2);
    expect(byUm.items.every((item) => item.text === null)).toBe(true);
  });
});
