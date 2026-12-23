import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { ErrorCode } from '../../../../common/errors.js';
import { FakeGoogleSheets } from '../../adapters/google-sheets.fake.js';
import { GoogleSheets } from '../../adapters/google-sheets.port.js';
import { GoogleSheetJob } from '../../google-sheet/google-sheet.job.js';

const API = '/api/v1/imports/google-sheet/leads';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const LINK =
  'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit#gid=7';
const HEADERS = [
  'Tên FC',
  'TÊN KHÁCH HÀNG',
  'CCCD',
  'SỐ ĐIỆN THOẠI',
  'NGÀY CẬP NHẬT LEAD',
];
type Agent = ReturnType<typeof request.agent>;
interface State {
  link: {
    status: string;
    enabled: boolean;
    errorCode: string | null;
    errorDetail: string | null;
    problemSince: string | null;
    importId: string | null;
    keptTotal: number;
    keptRows: { row: number; url: string }[];
  };
}

/** Decided 23/12/2026 (owner): one way from the sheet, all or nothing while anything is wrong. */
describe('Google Sheet sync (e2e)', () => {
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
  const run = async (checkOnly = false) =>
    (await head.post(`${API}/run`).send({ checkOnly }).expect(200))
      .body as State;
  const leads = async () =>
    (
      await ownerDb().query(
        `SELECT phone, full_name AS name, assigned_agent_code AS agent FROM leads
          WHERE phone LIKE '09881000%' ORDER BY phone`,
      )
    ).rows as { phone: string; name: string; agent: string | null }[];
  const problems = async (agent: Agent) =>
    (await agent.get(`${API}/problems`).expect(200)).body as {
      total: number;
      items: {
        cell: string;
        column: string | null;
        message: string;
        url: string;
      }[];
    };
  const told = async (agent: Agent) =>
    (
      (await agent.get('/api/v1/notifications').expect(200)).body.items as {
        type: string;
        data: { kind: string; sheet: string; count: number };
        link: string;
      }[]
    ).filter((item) => item.type === 'SHEET_SYNC');
  const tick = () => app.get(GoogleSheetJob).tick();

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
    sheet.rows = [
      HEADERS,
      [FC, 'Khách Sheet Một', '001099000001', 988100001, 46376],
      ['', 'Khách Sheet Hai', '001099000002', '0988100002', 46376],
      // A prefilled date is not a lead yet
      ['', '', '', '', 46376],
    ];
  });
  afterAll(() => stopApp(app));

  it('only the GA director and Admin link a sheet', async () => {
    for (const agent of [fc, um]) {
      await agent.get(API).expect(403);
      await agent.post(`${API}/run`).send({}).expect(403);
      await agent.get(`${API}/problems`).expect(403);
    }
    await admin.get(API).expect(200);
    expect((await head.get(API).expect(200)).body).toEqual({
      email: 'crm@test.iam.gserviceaccount.com',
      link: null,
    });
    await head.post(`${API}/run`).send({}).expect(404);
  });

  it('IMP-23, IMP-24: reads the headers and agents, and never offers an ID card column (PDP-1)', async () => {
    expect(
      (
        await head
          .post(`${API}/read`)
          .send({ link: 'https://evil.example/sheet' })
          .expect(400)
      ).body.error,
    ).toBe('google_sheet_link');
    const { body } = await head
      .post(`${API}/read`)
      .send({ link: LINK })
      .expect(200);
    expect(body).toMatchObject({
      tabId: 7,
      headerRow: 1,
      agents: [{ value: FC, agentCode: FC }],
    });
    expect(
      body.headers.map((item: { header: string }) => item.header),
    ).not.toContain('CCCD');
    expect(JSON.stringify(body.rows)).not.toContain('0988100002');

    const columns = [
      { field: 'agentValue', index: 0 },
      { field: 'fullName', index: 1 },
      { field: 'phone', index: 3 },
      { field: 'rowDate', index: 4 },
    ];
    const save = (list: object[]) =>
      head.put(API).send({
        link: LINK,
        tabId: 7,
        headerRow: 1,
        columns: list,
        agents: [],
      });
    // The phone is required, and the ID card column refused even when asked for by hand
    await save(columns.slice(0, 2)).expect(400);
    await save([
      ...columns.slice(0, 3),
      { field: 'externalId', index: 2 },
    ]).expect(400);
    expect((await save(columns).expect(200)).body.link).toMatchObject({
      enabled: false,
      status: 'IDLE',
    });
  });

  it('a check writes nothing; the sync writes at once, to the agent of the row', async () => {
    expect((await run(true)).link.status).toBe('CHECKED');
    expect(await leads()).toEqual([]);

    const { link } = await run();
    expect(link).toMatchObject({ status: 'OK', errorCode: null });
    expect(await leads()).toEqual([
      { phone: '0988100001', name: 'Khách Sheet Một', agent: FC },
      { phone: '0988100002', name: 'Khách Sheet Hai', agent: null },
    ]);
    expect(sheet.asked.has(2)).toBe(false);
    expect(
      (await head.get(`/api/v1/imports/${link.importId}`).expect(200)).body,
    ).toMatchObject({
      source: 'GOOGLE_SHEET',
      status: 'COMMITTED',
      sheets: [{ found: 2, inserted: 2 }],
    });

    // Nothing changed on the sheet: no new import
    expect((await run()).link.importId).toBe(link.importId);
  });

  it('one wrong cell stops the whole sheet, says where, and tells the director and Admin once', async () => {
    await head.put(`${API}/enabled`).send({ enabled: true }).expect(200);
    sheet.rows.push(
      [FC, 'Khách Sheet Ba', '', '0988100003', 46376],
      [FC, 'Khách Sheet Bốn', '', '09881', 46376],
      [FC, 'Khách Trùng', '', '0988100001', 46376],
    );
    await tick();
    await tick();
    await drainOutbox(app);
    const { link } = (await head.get(API).expect(200)).body as State;
    expect(link.status).toBe('BLOCKED');
    // The right row waits too
    expect(await leads()).toHaveLength(2);

    const found = await problems(head);
    expect(found.total).toBe(2);
    expect(found.items[0]).toMatchObject({
      cell: 'D6',
      column: 'SỐ ĐIỆN THOẠI',
      message: 'Số điện thoại "09881" không hợp lệ.',
      url: `${LINK}&range=D6`,
    });
    expect(found.items[1]).toMatchObject({ cell: 'D7', column: null });
    // CLAUDE.md rule 3: Admin did not link the sheet, so the message hides the phone
    expect(JSON.stringify(await problems(admin))).not.toContain('09881"');
    for (const agent of [head, admin])
      expect(await told(agent)).toEqual([
        expect.objectContaining({
          data: { kind: 'BLOCKED', sheet: 'LEADS', count: 2 },
          link: '/leads/google-sheet',
        }),
      ]);
    expect(await told(um)).toEqual([]);

    // Nobody writes it around the sync, and an uploaded file does not cancel it (IMP-2)
    const at = `/api/v1/imports/${link.importId}`;
    expect((await head.get(at).expect(200)).body).toMatchObject({
      canCommit: false,
      hasRows: true,
    });
    await head.post(`${at}/commit`).expect(409);
    await head.post(`${at}/cancel`).expect(409);
    const file = await head
      .post('/api/v1/imports')
      .send({
        fileName: 'khac.xlsx',
        kind: 'LEADS',
        sheets: [{ name: 'A', headers: ['TÊN KHÁCH HÀNG', 'SỐ ĐIỆN THOẠI'] }],
      })
      .expect(201);
    expect((await head.get(at).expect(200)).body.status).toBe('VALIDATED');
    await tick();
    expect(
      (await head.get(`/api/v1/imports/${file.body.id}`).expect(200)).body
        .status,
    ).toBe('PARSING');
  });

  it('a warning stops it too; once nothing is wrong everything waiting is written', async () => {
    sheet.rows = sheet.rows.slice(0, 5);
    sheet.rows[0] = [...HEADERS, 'NGUỒN SĐT'];
    const columns = [
      { field: 'agentValue', index: 0 },
      { field: 'fullName', index: 1 },
      { field: 'phone', index: 3 },
      { field: 'rowDate', index: 4 },
      { field: 'phoneSource', index: 5 },
    ];
    await head
      .put(API)
      .send({ link: LINK, tabId: 7, headerRow: 1, columns, agents: [] })
      .expect(200);
    sheet.rows[4] = [...sheet.rows[4], 'Nguồn không có'];
    expect((await run()).link.status).toBe('BLOCKED');
    expect((await problems(head)).items).toEqual([
      expect.objectContaining({ cell: 'F5', severity: 'warning' }),
    ]);
    expect(await leads()).toHaveLength(2);

    sheet.rows[4] = sheet.rows[4].slice(0, 5);
    expect((await run()).link).toMatchObject({
      status: 'OK',
      problemSince: null,
    });
    expect((await leads()).map((lead) => lead.phone)).toEqual([
      '0988100001',
      '0988100002',
      '0988100003',
    ]);
    expect((await problems(head)).total).toBe(0);
  });

  it('IMP-26: an edited row updates its lead only with a newer date', async () => {
    const [, first] = sheet.rows;
    first[1] = 'Khách Đổi Tên';
    // Not silently: the page lists the row, for as long as it says the same
    const kept = {
      status: 'OK',
      keptTotal: 1,
      keptRows: [{ row: 2, url: `${LINK}&range=2:2` }],
    };
    expect((await run()).link).toMatchObject(kept);
    expect((await run()).link).toMatchObject(kept);
    expect((await leads())[0].name).toBe('Khách Sheet Một');
    expect(
      (await head.delete(`${API}/kept-rows`).expect(200)).body.link.keptTotal,
    ).toBe(0);
    // The updated date is moved past the lead's last change in the CRM
    await ownerDb().query(
      `UPDATE leads SET updated_at = '2026-12-01' WHERE phone = '0988100001'`,
    );
    first[1] = 'Khách Đổi Tên Lần Hai';
    expect((await run()).link).toMatchObject({ status: 'OK', keptTotal: 0 });
    expect((await leads())[0].name).toBe('Khách Đổi Tên Lần Hai');
  });

  it('an agent name nobody has stops it, instead of a lead nobody looks after', async () => {
    // A code typed as a number, without its zeros (IMP-6)
    sheet.rows.push([100004, 'Khách Sheet Sáu', '', '0988100006', 46376]);
    sheet.rows.push(['Chị Lạ', 'Khách Sheet Bảy', '', '0988100007', 46376]);
    expect((await run()).link.status).toBe('BLOCKED');
    const { items } = await problems(head);
    expect(items).toEqual([expect.objectContaining({ cell: 'A7' })]);
    expect(items[0].message).toContain('Không nhận ra tư vấn viên');
    expect(await leads()).toHaveLength(3);

    sheet.rows[6][0] = '';
    expect((await run()).link.status).toBe('OK');
    expect((await leads()).slice(3)).toEqual([
      { phone: '0988100006', name: 'Khách Sheet Sáu', agent: FC },
      { phone: '0988100007', name: 'Khách Sheet Bảy', agent: null },
    ]);
  });

  it('Google out of reach for a moment does not tell the same problem again', async () => {
    const [, , , , , , last] = sheet.rows;
    last[3] = '0988';
    await tick();
    await drainOutbox(app);
    const before = await told(head);
    const { problemSince } = ((await head.get(API)).body as State).link;
    sheet.refuse = ErrorCode.GoogleUnavailable;
    await tick();
    expect(
      (await head.post(`${API}/run`).send({}).expect(409)).body.error,
    ).toBe('google_unavailable');
    sheet.refuse = null;
    await tick();
    await drainOutbox(app);
    expect(((await head.get(API)).body as State).link).toMatchObject({
      status: 'BLOCKED',
      problemSince,
    });
    expect(await told(head)).toHaveLength(before.length);
    last[3] = '0988100007';
    expect((await run()).link.status).toBe('OK');
  });

  it('refuses a sheet whose dates are typed for another country', async () => {
    sheet.locale = 'en_US';
    expect((await run()).link).toMatchObject({
      status: 'FAILED',
      errorCode: 'google_sheet_locale',
    });
    sheet.locale = 'vi_VN';
    expect((await run()).link.status).toBe('OK');
  });

  it('stops and says why when a column is renamed or the sheet is no longer shared', async () => {
    const headers = [...sheet.rows[0]];
    sheet.rows[0] = headers.map((name) =>
      name === 'SỐ ĐIỆN THOẠI' ? 'SĐT mới' : name,
    );
    expect((await run()).link).toMatchObject({
      status: 'FAILED',
      errorCode: 'google_sheet_columns',
      errorDetail: 'SỐ ĐIỆN THOẠI',
    });
    // A column that only moved is followed
    sheet.rows = [headers, ...sheet.rows.slice(1)].map((row) => [
      'STT',
      ...row,
    ]);
    expect((await run()).link.status).toBe('OK');

    sheet.refuse = ErrorCode.GoogleSheetAccess;
    expect((await run()).link).toMatchObject({
      status: 'FAILED',
      errorCode: 'google_sheet_access',
    });
    sheet.refuse = null;
    expect((await run()).link.status).toBe('OK');
  });

  it('TEN-7: another GA sees neither the sheet nor its problems', async () => {
    expect((await head2.get(API).expect(200)).body.link).toBeNull();
    expect(await problems(head2)).toEqual({
      items: [],
      total: 0,
      handovers: { items: [], canConfirm: false },
    });
    // Every GA shares its sheets with the same address, so the link alone must not open them
    const taken = await head2.post(`${API}/read`).send({ link: LINK });
    expect([taken.status, taken.body.error]).toEqual([409, 'google_sheet_taken']);
    const saved = await head2.put(API).send({
      link: LINK,
      tabId: 7,
      headerRow: 1,
      columns: [{ field: 'phone', index: 4 }],
      agents: [],
    });
    expect([saved.status, saved.body.error]).toEqual([409, 'google_sheet_taken']);
    await head2.delete(API).expect(404);
  });

  it('unlinking keeps the leads, and every change of the link is audited (AUD-3)', async () => {
    await head.delete(API).expect(204);
    expect(await leads()).toHaveLength(5);
    const { rows } = await ownerDb().query(
      `SELECT meta FROM audit_events WHERE entity = 'google_sheet' ORDER BY id`,
    );
    expect(rows.map((row: { meta: object }) => row.meta)).toEqual([
      expect.objectContaining({ tab: 'Chia Lead' }),
      expect.objectContaining({ enabled: true }),
      expect.objectContaining({ tab: 'Chia Lead' }),
      expect.objectContaining({ unlinked: true }),
    ]);
  });
});
