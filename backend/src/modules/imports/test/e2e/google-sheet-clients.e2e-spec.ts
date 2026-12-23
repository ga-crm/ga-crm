import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { FakeGoogleSheets } from '../../adapters/google-sheets.fake.js';
import { GoogleSheets } from '../../adapters/google-sheets.port.js';
import { GoogleSheetJob } from '../../google-sheet/google-sheet.job.js';

const API = '/api/v1/imports/google-sheet/clients';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const UM = '00100003';
const LINK =
  'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit#gid=7';
const HEADERS = [
  'STT',
  'Số HĐBH',
  'Bên mua BH',
  'NĐBH chính',
  'Tình trạng',
  'Ngày hiệu lực',
  'Ngày đáo hạn',
  'Định kỳ đóng phí',
  'Phí định kỳ/cơ bản định kỳ',
  'Mã Khách Hàng',
  'Điện thoại di động',
  'Số CCCD',
  'Tên FC',
];
type Agent = ReturnType<typeof request.agent>;
type Row = (string | number)[];

/** Decided 24/12/2026 (owner): the GA's clients and policies from a Google Sheet, each to its agent. */
describe('Google Sheet of clients (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let admin: Agent;
  let fc: Agent;
  let um: Agent;
  let head2: Agent;
  const sheet = new FakeGoogleSheets();

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/auth/sign-in/email')
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const row = (
    policy: string | number,
    client: string | number,
    name: string,
    phone: string,
    agent: string,
  ): Row => [
    1,
    policy,
    name,
    name,
    'Đang hiệu lực',
    46376,
    60000,
    'Năm',
    12_000_000,
    client,
    phone,
    '001099000001',
    agent,
  ];
  const run = async (checkOnly = false) =>
    (await head.post(`${API}/run`).send({ checkOnly }).expect(200)).body
      .link as {
      status: string;
      importId: string;
      errorCode: string | null;
    };
  const problems = async (agent = head) =>
    (await agent.get(`${API}/problems`).expect(200)).body as {
      total: number;
      items: { cell: string; column: string; message: string }[];
      handovers: {
        canConfirm: boolean;
        items: { id: string; from: string[]; to: string[]; cell: string }[];
      };
    };
  const confirm = (agent: Agent, importId: string, ids: string[]) =>
    agent.post(`${API}/handovers`).send({ importId, ids });
  const seenBy = async (agent: Agent) =>
    (
      (await agent.get('/api/v1/clients?q=Khách Hợp Đồng').expect(200)).body
        .items as { name: string }[]
    )
      .map((item) => item.name)
      .sort((a, b) => a.localeCompare(b, 'vi'));
  const policies = async () =>
    (
      await ownerDb().query(
        `SELECT p.policy_no AS policy, c.success_code AS client, c.name, c.phone,
                p.servicing_agent_code AS agent, p.base_premium_vnd::int AS premium
           FROM policies p JOIN clients c ON c.id = p.holder_client_id
          WHERE p.policy_no LIKE '00770000%' ORDER BY 1`,
      )
    ).rows as Record<string, unknown>[];

  beforeAll(async () => {
    app = await startApp((builder) =>
      builder.overrideProvider(GoogleSheets).useValue(sheet),
    );
    await seedDemoData(app, PASSWORD);
    [head, admin, fc, um, head2] = await Promise.all([
      as('head'),
      as('admin'),
      as('fc'),
      as('um'),
      as('head', 2),
    ]);
    sheet.title = 'Khách hàng GA';
    sheet.rows = [
      ['DANH SÁCH HỢP ĐỒNG'],
      HEADERS,
      // Google keeps the codes as numbers, without their zeros
      row(7700001, 77000001, 'Khách Hợp Đồng Một', '0977000001', FC),
      row(
        '007700002',
        '0077000002',
        'Khách Hợp Đồng Hai',
        '0977000002',
        'Chị Lạ',
      ),
      ['Tổng', '', '2 hợp đồng'],
    ];
  });
  afterAll(() => stopApp(app));

  it('only the GA director and Admin link it; another kind is refused', async () => {
    for (const agent of [fc, um]) {
      await agent.get(API).expect(403);
      await agent.get(`${API}/setup`).expect(403);
      await agent.post(`${API}/run`).send({}).expect(403);
    }
    await admin.get(API).expect(200);
    expect(
      (await head.get('/api/v1/imports/google-sheet/agents').expect(400)).body
        .error,
    ).toBe('invalid_input');
  });

  it('IMP-23, IMP-24: matches the insurer columns and asks for the agent column', async () => {
    const { body } = await head
      .post(`${API}/read`)
      .send({ link: LINK })
      .expect(200);
    expect(body.headerRow).toBe(2);
    expect(body.agents).toEqual([
      { value: FC, agentCode: FC },
      { value: 'Chị Lạ', agentCode: null },
    ]);
    expect(
      body.headers.map((item: { header: string }) => item.header),
    ).not.toContain('Số CCCD');
    const setup = (await head.get(`${API}/setup`).expect(200)).body;
    const required = setup.columns
      .filter((column: { required: boolean }) => column.required)
      .map((column: { field: string }) => column.field);
    expect(required).toContain('agentValue');

    const save = (columns: object[]) =>
      head.put(API).send({
        link: LINK,
        tabId: 7,
        headerRow: 2,
        columns,
        agents: [{ value: 'Chị Lạ', agentCode: null }],
      });
    await save(
      body.columns.filter(
        (column: { field: string }) => column.field !== 'agentValue',
      ),
    ).expect(400);
    await save([...body.columns, { field: 'fullName', index: 0 }]).expect(400);
    await save(body.columns).expect(200);
    // The lead sheet is a link of its own
    expect(
      (await head.get('/api/v1/imports/google-sheet/leads').expect(200)).body
        .link,
    ).toBeNull();
  });

  it('a name nobody has stops the whole sheet on its cell, and nothing is written', async () => {
    await head.put(`${API}/enabled`).send({ enabled: true }).expect(200);
    await app.get(GoogleSheetJob).tick();
    await drainOutbox(app);
    expect((await head.get(API).expect(200)).body.link.status).toBe('BLOCKED');
    const found = await problems();
    expect(found.total).toBe(1);
    expect(found.items[0]).toMatchObject({ cell: 'M4', column: 'Tên FC' });
    expect(found.items[0].message).toContain('Không nhận ra tư vấn viên');
    expect(await policies()).toEqual([]);
    const { items } = (await admin.get('/api/v1/notifications').expect(200))
      .body;
    expect(items[0]).toMatchObject({
      type: 'SHEET_SYNC',
      data: { kind: 'BLOCKED', sheet: 'CLIENTS', count: 1 },
      link: '/clients/google-sheet',
    });
  });

  it('writes each client and policy to the agent of its row, not to who linked the sheet', async () => {
    sheet.rows[3][12] = UM;
    expect((await run()).status).toBe('OK');
    expect(await policies()).toEqual([
      {
        policy: '007700001',
        client: '0077000001',
        name: 'Khách Hợp Đồng Một',
        phone: '0977000001',
        agent: FC,
        premium: 12_000_000,
      },
      {
        policy: '007700002',
        client: '0077000002',
        name: 'Khách Hợp Đồng Hai',
        phone: '0977000002',
        agent: UM,
        premium: 12_000_000,
      },
    ]);
    // PDP-1: the ID card column is never asked for
    expect(sheet.asked.has(11)).toBe(false);
    const clientsOf = async (agent: Agent) =>
      (
        (await agent.get('/api/v1/clients?q=Khách Hợp Đồng').expect(200)).body
          .items as { name: string }[]
      ).map((item) => item.name);
    expect(await clientsOf(fc)).toEqual(['Khách Hợp Đồng Một']);
  });

  it('CUS-3: an edited row updates its policy, and never replaces a phone the CRM has', async () => {
    sheet.rows[2][8] = 15_000_000;
    sheet.rows[2][10] = '0977000009';
    expect((await run()).status).toBe('OK');
    expect((await policies())[0]).toMatchObject({
      premium: 15_000_000,
      phone: '0977000001',
    });
  });

  it('a code that is wrong is one problem, on its cell; a policy of another agent is not moved', async () => {
    sheet.rows[2][9] = 'KH-1';
    sheet.rows[3][12] = FC;
    expect((await run()).status).toBe('BLOCKED');
    const found = await problems();
    expect(found.items.map(({ cell }) => cell)).toEqual(['J3']);
    expect(found.handovers.items.map(({ cell }) => cell)).toEqual(['B4']);
    expect((await policies()).map(({ agent }) => agent)).toEqual([FC, UM]);

    sheet.rows[2][9] = 77000001;
    sheet.rows[3][12] = UM;
    expect((await run()).status).toBe('OK');
  });

  it('the GA director confirms who a policy goes to, and its client goes with it', async () => {
    sheet.rows[2][12] = UM;
    const { status, importId } = await run();
    expect(status).toBe('BLOCKED');
    const { handovers } = await problems();
    expect(handovers.canConfirm).toBe(true);
    expect(handovers.items).toEqual([
      expect.objectContaining({
        kind: 'POLICY',
        policyNo: '007700001',
        clientName: 'Khách Hợp Đồng Một',
        cell: 'B3',
      }),
    ]);
    const [{ id }] = handovers.items;
    // Admin sees it waiting, and only the director decides
    expect((await problems(admin)).handovers.canConfirm).toBe(false);
    await confirm(admin, importId, [id]).expect(403);
    await confirm(fc, importId, [id]).expect(403);
    await confirm(head2, importId, [id]).expect(404);
    for (const [on, what] of [
      [importId, 'POLICY:007700002:x:y'],
      ['01a2a3f4-f66d-7320-8eb6-c4c13f4c801d', id],
    ])
      expect((await confirm(head, on, [what]).expect(409)).body.error).toBe(
        'google_sheet_changed',
      );
    expect(await seenBy(fc)).toEqual(['Khách Hợp Đồng Một']);

    // The automatic sync is on, so it is written at once
    const { body } = await confirm(head, importId, [id]).expect(200);
    expect(body.link.status).toBe('OK');
    expect((await policies()).map(({ agent }) => agent)).toEqual([UM, UM]);
    expect(await seenBy(fc)).toEqual([]);
    expect(await seenBy(um)).toEqual([
      'Khách Hợp Đồng Hai',
      'Khách Hợp Đồng Một',
    ]);
    const { rows } = await ownerDb().query(
      `SELECT meta FROM audit_events WHERE entity = 'google_sheet' AND action = 'ASSIGN'`,
    );
    expect(rows).toEqual([
      { meta: expect.objectContaining({ kind: 'CLIENTS', count: 1 }) },
    ]);

    // The confirmation is spent: going back asks again
    sheet.rows[2][12] = FC;
    expect((await run()).status).toBe('BLOCKED');
    sheet.rows[2][12] = UM;
    expect((await run()).status).toBe('OK');
  });

  it('a new policy never shows an agent the client of another without the director', async () => {
    sheet.rows.splice(
      4,
      0,
      row('007700003', '0077000001', 'Khách Hợp Đồng Một', '', FC),
    );
    const { status, importId } = await run();
    expect(status).toBe('BLOCKED');
    expect(await seenBy(fc)).toEqual([]);
    const { total, handovers } = await problems();
    expect(total).toBe(0);
    expect(handovers.items).toMatchObject([
      { kind: 'CLIENT', policyNo: null, cell: 'J5' },
    ]);
    await confirm(
      head,
      importId,
      handovers.items.map(({ id }) => id),
    ).expect(200);
    // Both look after the client now, each with their own policy
    expect(await seenBy(fc)).toEqual(['Khách Hợp Đồng Một']);
    expect(await seenBy(um)).toContain('Khách Hợp Đồng Một');
  });

  it('two rows that say something else of one client are an error on the lower one', async () => {
    sheet.rows[4][2] = 'Khách Hợp Đồng Mốt';
    expect((await run()).status).toBe('BLOCKED');
    const { items } = await problems();
    expect(items).toMatchObject([{ cell: 'C5', column: 'Bên mua BH' }]);
    expect(items[0].message).toContain('dòng 3');
    sheet.rows[4][2] = 'Khách Hợp Đồng Một';
    expect((await run()).status).toBe('OK');
  });

  it('linking the sheet again writes only the rows that changed', async () => {
    await ownerDb().query(
      `UPDATE clients SET name = 'Khách Hợp Đồng Sửa Tay' WHERE success_code = '0077000001'`,
    );
    sheet.rows = sheet.rows.map((cells) => ['', ...cells]);
    sheet.rows[3][9] = 20_000_000;
    const { columns, headerRow } = (
      await head.post(`${API}/read`).send({ link: LINK }).expect(200)
    ).body;
    await head
      .put(API)
      .send({
        link: LINK,
        tabId: 7,
        headerRow,
        // A column no longer wanted changes no row either
        columns: columns.filter(
          ({ field }: { field: string }) => field !== 'phone',
        ),
        agents: [],
      })
      .expect(200);
    expect((await run()).status).toBe('OK');
    expect(await policies()).toMatchObject([
      { policy: '007700001', name: 'Khách Hợp Đồng Sửa Tay' },
      { policy: '007700002', premium: 20_000_000 },
      { policy: '007700003' },
    ]);
  });

  it('TEN-7: another GA sees neither the sheet nor its problems', async () => {
    expect((await head2.get(API).expect(200)).body.link).toBeNull();
    expect(await problems(head2)).toEqual({
      items: [],
      total: 0,
      handovers: { items: [], canConfirm: false },
    });
    await head2.delete(API).expect(404);
    await head.delete(API).expect(204);
    expect(await policies()).toHaveLength(3);
  });
});
