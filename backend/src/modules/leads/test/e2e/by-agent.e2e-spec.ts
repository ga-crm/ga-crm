import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const UM = '00100003';
type Agent = ReturnType<typeof request.agent>;
type Row = {
  agentCode: string | null;
  name: string | null;
  rank: string | null;
  working: boolean;
  total: number;
  stages: Record<string, number>;
  overdue: number;
  unseen: number;
  newThisMonth: number;
  potential: number;
  contacted: number;
  reported: number;
};

/**
 * Decided 09/12/2026 (owner): the lead list's overview by agent, for lead managers; since
 * 15/12/2026 for line managers (UM, BM) too, with the agents of their line.
 */
describe('Lead overview by agent (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let um: Agent;
  let head2: Agent;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const overview = async (agent: Agent) =>
    (await agent.get(`${API}/leads/by-agent`).expect(200)).body.items as Row[];

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, um, head2] = await Promise.all([
      as('head'),
      as('fc'),
      as('um'),
      as('head', 2),
    ]);
    const leads = [
      {
        fullName: 'Lead Tổng quan 1',
        phone: '0937100001',
        assignedAgentCode: FC,
      },
      {
        fullName: 'Lead Tổng quan 2',
        phone: '0937100002',
        assignedAgentCode: FC,
      },
      { fullName: 'Lead Tổng quan 3', phone: '0937100003' },
    ];
    const ids: string[] = [];
    for (const lead of leads)
      ids.push(
        (
          await head
            .post(`${API}/leads`)
            .send({ ...lead, source: 'Facebook', consent: true })
            .expect(201)
        ).body.id,
      );
    // The FC classifies their first lead as interested in life insurance: contacted and reported
    await fc
      .patch(`${API}/leads/${ids[0]}`)
      .send({ interest: 'LIFE' })
      .expect(200);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('counts each agent’s leads by stage, with unassigned leads first, and adds up to the list', async () => {
    const items = await overview(head);
    expect(items[0].agentCode).toBeNull();
    expect(items[0].total).toBeGreaterThanOrEqual(1);
    const fcRow = items.find((item) => item.agentCode === FC)!;
    expect(fcRow).toMatchObject({ rank: 'FC', working: true });
    expect(fcRow.total).toBeGreaterThanOrEqual(2);
    // The second lead is still new and the FC has not opened it; the first one they classified
    expect(fcRow.stages.NEW).toBeGreaterThanOrEqual(1);
    expect(fcRow.unseen).toBeGreaterThanOrEqual(1);
    for (const item of items)
      expect(
        Object.values(item.stages).reduce((sum, count) => sum + count, 0),
      ).toBe(item.total);
    const counts = (await head.get(`${API}/leads/counts`).expect(200)).body;
    // Decided 17/12/2026: "Lead hoạt động" counts the held leads, the pool the rest
    expect(items.reduce((sum, item) => sum + item.total, 0)).toBe(
      counts.all + counts.unassigned,
    );
    // A working agent with no lead still has a row
    expect(items.some((item) => item.agentCode === UM)).toBe(true);
  });

  it('counts leads new this month, potential, contacted and reported (decided 10/12/2026)', async () => {
    const before = (await overview(head)).find(
      (item) => item.agentCode === FC,
    )!;
    const id = (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: 'Lead Tổng quan 4',
          phone: '0937100004',
          assignedAgentCode: FC,
          source: 'Facebook',
          consent: true,
        })
        .expect(201)
    ).body.id;
    const added = (await overview(head)).find((item) => item.agentCode === FC)!;
    // Received today, so this month; not contacted or reported yet
    expect(added.newThisMonth).toBe(before.newThisMonth + 1);
    expect(added.contacted).toBe(before.contacted);
    expect(added.reported).toBe(before.reported);
    expect(added.potential).toBe(before.potential);
    // A progress note is a report, not a contact
    await fc
      .patch(`${API}/leads/${id}`)
      .send({ description: 'Đã gửi bảng minh họa' })
      .expect(200);
    const noted = (await overview(head)).find((item) => item.agentCode === FC)!;
    expect(noted.reported).toBe(before.reported + 1);
    // Interested in life insurance (an opportunity value): potential and contacted
    await fc.patch(`${API}/leads/${id}`).send({ interest: 'LIFE' }).expect(200);
    const after = (await overview(head)).find((item) => item.agentCode === FC)!;
    expect(after.potential).toBe(before.potential + 1);
    expect(after.contacted).toBe(before.contacted + 1);
    expect(after.reported).toBe(before.reported + 1);
    for (const item of [after, ...(await overview(head))]) {
      expect(item.contacted).toBeLessThanOrEqual(item.total);
      expect(item.reported).toBeLessThanOrEqual(item.total);
      expect(item.potential).toBeLessThanOrEqual(item.total);
    }
  });

  it('LEAD-6: an agent is refused', async () => {
    await fc.get(`${API}/leads/by-agent`).expect(403);
  });

  it('decided 15/12/2026: a line manager gets the rows of their line only, with the same counts', async () => {
    const line = await overview(um);
    const codes = line.map((item) => item.agentCode);
    expect(codes).toEqual(expect.arrayContaining([UM, FC]));
    // Not the unassigned leads, nor the agents above or beside them on the tree
    expect(codes).not.toContain(null);
    expect(codes).not.toContain('00100001');
    expect(codes).not.toContain('00100002');
    const all = await overview(head);
    for (const item of line)
      expect(item).toEqual(all.find((row) => row.agentCode === item.agentCode));
  });

  it('TEN-7: GA-2 sees none of GA-1’s agents or leads', async () => {
    const items = await overview(head2);
    expect(
      items.some((item) => item.agentCode === FC || item.agentCode === UM),
    ).toBe(false);
    expect(items.some((item) => item.agentCode?.startsWith('001'))).toBe(false);
  });
  it("decided 13/12/2026: the tracking sheet counts by the GA's interests, care statuses and sources, and adds up", async () => {
    type Sheet = {
      columns: Record<string, { code: string; label: string }[]>;
      total: Row & {
        newToday: number;
        newThisWeek: number;
        lateContact: number;
        interests: Record<string, number>;
        careStatuses: Record<string, number>;
        sources: Record<string, number>;
        otherSource: number;
      };
      items: Sheet['total'][];
    };
    const sheet = async (agent: Agent) =>
      (await agent.get(`${API}/leads/tracking`).expect(200)).body as Sheet;
    const before = await sheet(head);
    expect(before.columns.interests.map((item) => item.code)).toEqual(
      expect.arrayContaining(['LIFE', 'NOT_REACHED', 'HEALTH_CARD']),
    );
    // Decided 20/12/2026 (owner): each level of care is a column; the hidden "Đang chăm sóc" is not
    expect(before.columns.careStatuses.map((item) => item.code)).toEqual(
      expect.arrayContaining(['HIGH_POTENTIAL', 'LOW_POTENTIAL']),
    );
    expect(before.columns.careStatuses.map((item) => item.code)).not.toContain(
      'CARING',
    );
    expect(before.columns.sources.map((item) => item.code)).toContain(
      'Facebook',
    );
    // The FC's lead: interested in life insurance and being cared for, from Facebook
    const id = (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: 'Lead Theo dõi 1',
          phone: '0937100011',
          assignedAgentCode: FC,
          source: 'Facebook',
          consent: true,
        })
        .expect(201)
    ).body.id;
    await fc
      .patch(`${API}/leads/${id}`)
      .send({ interest: 'LIFE', careStatus: 'HIGH_POTENTIAL' })
      .expect(200);
    const after = await sheet(head);
    const fcOf = (data: Sheet) =>
      data.items.find((item) => item.agentCode === FC)!;
    const was = fcOf(before);
    const now = fcOf(after);
    expect(now.total).toBe(was.total + 1);
    expect(now.newThisMonth).toBe(was.newThisMonth + 1);
    // Decided 15/12/2026: received today, so new today and this week too
    expect(now.newToday).toBe(was.newToday + 1);
    expect(now.newThisWeek).toBe(was.newThisWeek + 1);
    expect(after.total.newToday).toBe(
      after.items.reduce((sum, item) => sum + item.newToday, 0),
    );
    expect(now.interests.LIFE).toBe((was.interests.LIFE ?? 0) + 1);
    expect(now.careStatuses.HIGH_POTENTIAL).toBe(
      (was.careStatuses.HIGH_POTENTIAL ?? 0) + 1,
    );
    expect(now.careStatuses.LOW_POTENTIAL ?? 0).toBe(
      was.careStatuses.LOW_POTENTIAL ?? 0,
    );
    expect(now).not.toHaveProperty('caringPotential');
    expect(now.sources.Facebook).toBe((was.sources.Facebook ?? 0) + 1);
    // Unassigned first; the GA row adds up the rows, and each row's sources make its total
    expect(after.items[0].agentCode).toBeNull();
    expect(after.total.total).toBe(
      after.items.reduce((sum, item) => sum + item.total, 0),
    );
    for (const item of [after.total, ...after.items])
      expect(
        Object.entries(item.sources)
          .filter(([code]) =>
            after.columns.sources.some((column) => column.code === code),
          )
          .reduce((sum, [, n]) => sum + n, item.otherSource),
      ).toBe(item.total);
    // LEAD-6 + TEN-7: not an agent, and only their own GA
    await fc.get(`${API}/leads/tracking`).expect(403);
    // Decided 15/12/2026: a line manager's sheet holds their line, and its total adds up the line
    const line = await sheet(um);
    expect(line.items.map((item) => item.agentCode)).not.toContain(null);
    expect(fcOf(line)).toEqual(fcOf(after));
    expect(line.total.total).toBe(
      line.items.reduce((sum, item) => sum + item.total, 0),
    );
    expect(
      (await sheet(head2)).items.some((item) => item.agentCode === FC),
    ).toBe(false);
  });

  it('decided 15/12/2026: the sheet counts the leads received from one day to another, and refuses a wrong range', async () => {
    type Sheet = {
      total: Row & { newToday: number; newThisWeek: number };
      items: Sheet['total'][];
    };
    const day = (shift: number) => {
      const date = new Date(Date.now() + 7 * 3_600_000);
      date.setUTCDate(date.getUTCDate() + shift);
      return date.toISOString().slice(0, 10);
    };
    const sheet = async (query: Record<string, string>) =>
      (await head.get(`${API}/leads/tracking`).query(query).expect(200))
        .body as Sheet;
    await head
      .post(`${API}/leads`)
      .send({ fullName: 'Lead Theo ngày', phone: '0937100012', assignedAgentCode: FC, source: 'Facebook', consent: true })
      .expect(201);
    const all = await sheet({});
    const today = await sheet({ from: day(0), to: day(0) });
    const before = await sheet({ to: day(-1) });
    // The leads of today and those before add up to every lead
    expect(today.total.total).toBeGreaterThan(0);
    expect(today.total.total + before.total.total).toBe(all.total.total);
    expect(today.total.newToday).toBe(today.total.total);
    // "New today" counts back from the range's last day, so yesterday has none of today's
    expect(before.total.newToday).toBe(0);
    expect((await sheet({ from: day(0) })).total.total).toBe(today.total.total);
    // DATA-2 and the filter rules: a real day, not later than today, the end not before the start
    for (const query of [
      { from: '2026-02-30' },
      { to: '15/12/2026' },
      { to: day(1) },
      { from: day(-1), to: day(-2) },
    ])
      expect(
        (await head.get(`${API}/leads/tracking`).query(query).expect(400)).body
          .error,
      ).toBe('invalid_input');
  });

  it('decided 22/12/2026: the tracking sheet counts only the leads with the care result picked', async () => {
    type Sheet = {
      total: Row & { careStatuses: Record<string, number> };
    };
    const sheet = async (query: Record<string, string>) =>
      (await head.get(`${API}/leads/tracking`).query(query).expect(200))
        .body as Sheet;
    const all = await sheet({});
    const high = await sheet({ care: 'HIGH_POTENTIAL' });
    const none = await sheet({ care: 'NONE' });
    // As many leads as the column counts, and only that column has any
    expect(high.total.total).toBe(all.total.careStatuses.HIGH_POTENTIAL);
    expect(high.total.total).toBeGreaterThan(0);
    expect(Object.keys(high.total.careStatuses)).toEqual(['HIGH_POTENTIAL']);
    // The leads with no care result yet, and those of each result, make every lead
    const cared = Object.values(all.total.careStatuses).reduce(
      (sum, n) => sum + n,
      0,
    );
    expect(none.total.total).toBe(all.total.total - cared);
    expect(none.total.careStatuses).toEqual({});
    // The same rule as the list's filter (CLAUDE.md rule 11): a code, never free text
    expect(
      (
        await head
          .get(`${API}/leads/tracking`)
          .query({ care: "x' OR 1=1" })
          .expect(400)
      ).body.error,
    ).toBe('invalid_input');
  });

  it('decided 30/12/2026: customers on the client side are left out of an agent’s list', async () => {
    const add = async (phone: string) =>
      (await head.post(`${API}/leads`).send({ fullName: `[Khách] ${phone}`, phone, source: 'Facebook', assignedAgentCode: FC }).expect(201)).body.id as string;
    const [submitted, won, open] = [await add('0937100091'), await add('0937100092'), await add('0937100093')];
    await ownerDb().query(`UPDATE leads SET stage = 'SUBMITTED' WHERE id = $1`, [submitted]);
    await ownerDb().query(`UPDATE leads SET care_status = 'WON' WHERE id = $1`, [won]);
    const ids = async (query: object) =>
      ((await head.get(`${API}/leads`).query({ assignee: FC, pageSize: 50, ...query }).expect(200)).body.items as { id: string }[]).map((item) => item.id);
    expect(await ids({})).toEqual(expect.arrayContaining([submitted, won, open]));
    const left = await ids({ notClient: '1' });
    expect(left).toContain(open);
    expect(left).not.toContain(submitted);
    expect(left).not.toContain(won);
    await head.get(`${API}/leads`).query({ notClient: 'yes' }).expect(400);
  });

  it('decided 30/12/2026: counts each lead by the latest result its own agent logged', async () => {
    type Sheet = { items: { agentCode: string | null; total: number; results: Record<string, number> }[] };
    const OTHER = '00100003';
    const row = async (code: string) =>
      ((await head.get(`${API}/leads/tracking`).expect(200)).body as Sheet).items.find((item) => item.agentCode === code)!;
    const listed = async (code: string, careResult: string) =>
      ((await head.get(`${API}/leads`).query({ assignee: code, careResult, pageSize: 50 }).expect(200)).body as { total: number; items: { id: string }[] });
    const before = await row(FC);
    const id = (
      await head.post(`${API}/leads`).send({ fullName: '[Kết quả] Lead', phone: '0937100095', source: 'Facebook', assignedAgentCode: FC }).expect(201)
    ).body.id as string;
    expect((await listed(FC, 'NONE')).items.map((item) => item.id)).toContain(id);
    const care = (result: string) => fc.post(`${API}/leads/${id}/care`).send({ kind: 'CALL', result, next: 'TOMORROW' }).expect(201);
    await care('TALKED');
    await care('NO_ANSWER');
    // Only the latest counts
    const now = await row(FC);
    expect(now.results.NO_ANSWER).toBe((before.results.NO_ANSWER ?? 0) + 1);
    expect(now.results.TALKED ?? 0).toBe(before.results.TALKED ?? 0);
    // Every count opens as many leads, and with those that have none they make the total
    let sum = 0;
    for (const result of ['NO_ANSWER', 'TALKED', 'APPOINTMENT', 'REFUSED', 'NONE']) {
      const { total } = await listed(FC, result);
      if (result !== 'NONE') expect(total).toBe(now.results[result] ?? 0);
      sum += total;
    }
    expect(sum).toBe(now.total);
    // A line manager reads the same for their line; an agent has no report (LEAD-6)
    const line = ((await um.get(`${API}/leads/tracking`).expect(200)).body as Sheet).items.find((item) => item.agentCode === FC)!;
    expect(line.results).toEqual(now.results);
    expect((await um.get(`${API}/leads`).query({ assignee: FC, careResult: 'NO_ANSWER' }).expect(200)).body.total).toBe(now.results.NO_ANSWER);
    // Given to someone else, it starts again: nobody answered the agent before, not them
    await head.post(`${API}/leads/assign`).send({ leadIds: [id], agentCode: OTHER }).expect((response) => expect(response.status).toBeLessThan(300));
    expect((await listed(OTHER, 'NONE')).items.map((item) => item.id)).toContain(id);
    expect((await listed(OTHER, 'NO_ANSWER')).items.map((item) => item.id)).not.toContain(id);
    await head.get(`${API}/leads`).query({ careResult: 'MAYBE' }).expect(400);
    // TEN-7
    expect((await head2.get(`${API}/leads`).query({ careResult: 'NO_ANSWER' }).expect(200)).body.items).toEqual([]);
  });

  it('decided 17/12/2026: every count of the sheet opens as many leads in the list, in a date range too', async () => {
    type Counted = Record<string, number> & {
      agentCode: string | null;
      interests: Record<string, number>;
      careStatuses: Record<string, number>;
      sources: Record<string, number>;
    };
    type Sheet = {
      columns: Record<string, { code: string }[]>;
      total: Counted;
      items: Counted[];
    };
    const metrics = [
      'newToday',
      'newThisWeek',
      'newThisMonth',
      'contacted',
      'lateContact',
      'nextMissed',
      'otherSource',
    ];
    const groups = [
      ['interests', 'interest'],
      ['careStatuses', 'care'],
      ['sources', 'source'],
    ] as const;
    for (const range of [{}, { from: '2026-01-01', to: '2026-12-10' }]) {
      const data = (
        await head.get(`${API}/leads/tracking`).query(range).expect(200)
      ).body as Sheet;
      const rows: [string | null, Counted][] = [
        ...data.items.map((item): [string, Counted] => [
          item.agentCode ?? 'NONE',
          item,
        ]),
        [null, data.total],
      ];
      for (const [assignee, row] of rows) {
        const cells: [Record<string, string>, number][] = [
          [{}, row.total],
          ...metrics.map((metric): [Record<string, string>, number] => [
            { metric },
            row[metric],
          ]),
          ...groups.flatMap(([group, filter]) =>
            data.columns[group].map(
              ({ code }): [Record<string, string>, number] => [
                { [filter]: code },
                row[group][code] ?? 0,
              ],
            ),
          ),
        ];
        for (const [filter, expected] of cells) {
          const listed = (
            await head
              .get(`${API}/leads`)
              .query({
                pageSize: 1,
                ...range,
                ...(assignee ? { assignee } : {}),
                ...filter,
              })
              .expect(200)
          ).body.total as number;
          expect({ assignee, filter, listed }).toEqual({
            assignee,
            filter,
            listed: expected,
          });
        }
      }
    }
    const bad = await head
      .get(`${API}/leads`)
      .query({ metric: 'overdue' })
      .expect(400);
    expect(bad.body.error).toBe('invalid_input');
    // TEN-7: another GA finds none of these leads
    expect(
      (
        await head2
          .get(`${API}/leads`)
          .query({ assignee: FC, metric: 'contacted' })
          .expect(200)
      ).body.total,
    ).toBe(0);
  });
});
