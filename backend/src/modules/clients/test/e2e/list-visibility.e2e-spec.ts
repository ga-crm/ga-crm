import type { INestApplication } from '@nestjs/common';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { confirmImport } from '../../../../../test/support/imports.js';
import { clientIdOf } from '../../../../../test/support/clients.js';
import { connection } from '../../../../../test/support/collections.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import {
  demoEmail,
  seedDemoData,
  withoutAgentCode,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const UM = '00100003';
/** The GA director's own agent code (decided 27/11/2026: the director is the top of the tree). */
const HEAD = '00100001';
const HEAD2 = '00200001';
const MASKED = '**********';
/** A FC in another branch of GA-1, under the BM but not under the UM. */
const PEER = '00100096';
type Agent = ReturnType<typeof request.agent>;
type Cell = string | number | null;
interface SheetInput {
  name: string;
  headers: string[];
  rows: Cell[][];
}

const CLIENT_HEADERS = [
  'Mã Khách Hàng',
  'Bên Mua BH',
  'Nhóm Khách Hàng',
  'Ngày Sinh',
  'Giới Tính',
];
const POLICY_HEADERS = [
  'Số HĐBH',
  'Mã KH BMBH',
  'Mã NĐBH chính',
  'Mã đại lý',
  'Bên mua BH',
  'NĐBH chính',
  'Tình trạng',
  'Ngày hiệu lực',
  'Ngày đáo hạn',
  'Tỉ lệ chia',
  'Định kỳ đóng phí',
  'Ngày đến hạn đóng phí',
  'Phí định kỳ/cơ bản định kỳ',
];
const policy = (
  policyNo: string,
  client: string,
  agent: string,
  patch: { split?: string; status?: string; due?: string; name?: string } = {},
): Cell[] => [
  policyNo,
  client,
  client,
  agent,
  patch.name ?? 'Khách Hợp Đồng',
  patch.name ?? 'Khách Hợp Đồng',
  patch.status ?? 'Đang hiệu lực',
  '01/06/2024',
  '01/06/2044',
  patch.split ?? '',
  'Năm',
  patch.due ?? '01/06/2099',
  '12000000',
];

/** Section 10 and 12: Success sheets 02-05, and the client book they feed (slice 4a). */
describe('Clients from Success files (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let um: Agent;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };

  /** IMP-3: start, send each sheet, validate, and commit unless asked not to. */
  const importFile = async (
    agent: Agent,
    sheets: SheetInput[],
    commit = true,
    agentFile?: string,
  ) => {
    const { id } = (
      await agent
        .post(`${API}/imports`)
        .send({
          fileName: 'success.xlsx',
          snapshotDate: '2026-11-10',
          kind: 'SUCCESS',
          // Decided 30/11/2026: one scope per screen
          scope:
            sheets[0]?.name === '01_Agents'
              ? 'AGENTS'
              : sheets[0]?.name === '07_Activities'
                ? 'ACTIVITIES'
                : 'CLIENTS',
          agentFile,
          sheets: sheets.map(({ name, headers }) => ({ name, headers })),
        })
        .expect(201)
    ).body;
    for (const sheet of sheets) {
      await agent
        .post(`${API}/imports/${id}/rows`)
        .send({
          sheet: sheet.name,
          rows: sheet.rows.map((c, index) => ({ r: index + 2, c })),
        })
        .expect(200);
    }
    const preview = (
      await agent.post(`${API}/imports/${id}/validate`).expect(200)
    ).body;
    const done = commit ? (await confirmImport(agent, id, head)).body : null;
    const problems = (
      await agent
        .get(`${API}/imports/${id}/errors`)
        .query({ pageSize: 200 })
        .expect(200)
    ).body.items as {
      sheet: string;
      row: number;
      code: string;
      severity: string;
    }[];
    const sheetOf = (name: string) =>
      (done ?? preview).sheets.find(
        (item: { name: string }) => item.name === name,
      );
    return { id, preview, done, problems, sheetOf };
  };
  const list = async (agent: Agent, query: Record<string, string> = {}) =>
    (await agent.get(`${API}/clients`).query(query).expect(200)).body;
  /** The Success codes of the clients a list shows (the API itself only gives ids). */
  const codesOf = async (page: { items: { id: string }[] }) => {
    const { rows } = await ownerDb().query<{ success_code: string }>(
      `SELECT success_code FROM clients WHERE id = ANY($1::uuid[])`,
      [page.items.map((item) => item.id)],
    );
    return rows
      .map((row) => row.success_code)
      .sort((a, b) => a.localeCompare(b));
  };
  const open = async (agent: Agent, code: string, status = 200) =>
    agent.get(`${API}/clients/${await clientIdOf(code)}`).expect(status);

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    head = await as('head');
    fc = await as('fc');
    um = await as('um');
    await head
      .post(`${API}/agents`)
      .send({
        agentCode: PEER,
        name: 'FC Nhánh Khác',
        rank: 'FC',
        status: 'Đang hoạt động',
        startDate: '2024-01-01',
        managerCode: '00100002',
      })
      .expect(201);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('test 28: every sheet of the templates as downloaded imports with no errors', async () => {
    const head2 = await as('head', 2);
    /** Decided 30/11/2026: one template per "Dữ liệu" screen, imported on that screen. */
    const template = async (file: string) => {
      const res = await head2
        .get(`${API}/imports/templates/${file}`)
        .buffer(true)
        .parse((response, callback) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(res.body as never);
      return workbook.worksheets
        .filter((sheet) => /^0[1-57]_/.test(sheet.name))
        .map((sheet): SheetInput => {
          const headers = (sheet.getRow(1).values as string[]).slice(1);
          const rows: Cell[][] = [];
          sheet.eachRow((row, number) => {
            if (number === 1) return;
            rows.push(
              headers.map(
                (_, index) => (row.getCell(index + 1).value as Cell) ?? '',
              ),
            );
          });
          return { name: sheet.name, headers, rows };
        });
    };
    const agents = await template('AGENTS.xlsx');
    const clients = await template('CLIENTS.xlsx');
    const activities = await template('ACTIVITIES.xlsx');
    expect(
      [agents, clients, activities].map((sheets) =>
        sheets.map((sheet) => sheet.name),
      ),
    ).toEqual([
      ['01_Agents'],
      ['02_Clients', '03_Policies', '04_Policy_Products', '05_Applications'],
      ['07_Activities'],
    ]);

    // The agents first: the policies and activities name them
    const results = [];
    for (const sheets of [agents, clients, activities]) {
      const result = await importFile(head2, sheets);
      expect(result.preview.errorsTotal).toBe(0);
      expect(result.preview.warningsTotal).toBe(0);
      results.push(result);
    }
    const [, { sheetOf }, fromActivities] = results;
    expect(sheetOf('02_Clients')).toMatchObject({ found: 1, inserted: 1 });
    expect(sheetOf('03_Policies')).toMatchObject({ found: 1, inserted: 1 });
    expect(sheetOf('04_Policy_Products')).toMatchObject({
      found: 2,
      inserted: 2,
    });
    expect(sheetOf('05_Applications')).toMatchObject({ found: 1, inserted: 1 });
    expect(fromActivities.sheetOf('07_Activities')).toMatchObject({
      found: 1,
      inserted: 1,
    });

    const { body } = await open(head2, '0000000001');
    // Decided 03/12/2026: "Mã Khách Hàng" shows to whoever sees the client
    expect(body.client).toMatchObject({
      id: await clientIdOf('0000000001'),
      successCode: '0000000001',
      name: 'Nguyễn Văn Khách',
      tier: 'Vàng',
      dob: '1985-05-12',
      idUpdated: true,
      birthDayMonth: '12/05',
      manual: false,
    });
    // Decided 03/12/2026: the client file's columns are back, D-Connect included. Decided
    // 06/12/2026: whoever imports customer data owns it, so the director who imported the
    // template looks after the client and sees its contact data (PDP-3)
    expect(body.client).toMatchObject({
      usesDconnect: true,
      careInfo: 'Khách thích được gọi buổi tối.',
      phone: '0900000201',
      email: 'khach@example.com',
      address: 'Hà Nội',
    });
    // 05_Applications keeps the agent it names (section 12.2), who looks after the client too
    expect(
      (
        await connection
          .collection('clients')
          .findOne({ successCode: '0000000001' })
      )?.ownerAgentCodes,
    ).toEqual([HEAD2, '9000001']);
    // TEN-7: GA-1 does not see it
    await open(head, '0000000001', 404);
    // PDP-3 (changed 15/12/2026): Admin of GA-2 sees every client's contact data
    const shown = (await open(await as('admin', 2), '0000000001')).body.client;
    expect(shown).toMatchObject({
      email: 'khach@example.com',
      address: 'Hà Nội',
    });
    expect(shown.phone).not.toBe(MASKED);
    expect(body.policies).toHaveLength(1);
    // Decided 06/12/2026: the policy is written under the uploader, whatever agent the file names
    expect(body.policies[0]).toMatchObject({
      policyNo: '000000001',
      active: true,
      roles: ['PO', 'LI'],
      servicingAgentCode: HEAD2,
      agents: [
        expect.objectContaining({
          agentCode: HEAD2,
          splitPercent: 100,
          isServicing: true,
        }),
      ],
    });
    expect(
      body.policies[0].products.map(
        (item: { productCode: string }) => item.productCode,
      ),
    ).toEqual(['P001', 'R002']);
    expect(body.applications).toEqual([
      expect.objectContaining({
        applicationNo: 'A0001',
        agentCode: '9000001',
        apeVnd: 12_000_000,
      }),
    ]);
  });

  it("CUS-4 + CUS-7: a FC's own file makes the clients theirs; the manager sees them but does not own them", async () => {
    const { sheetOf, problems } = await importFile(fc, [
      {
        name: '02_Clients',
        headers: CLIENT_HEADERS,
        rows: [
          ['1000000001', 'Trần Văn Một', 'Bạc', '01/02/1990', 'Nam'],
          // IMP-6: Excel dropped the leading zeros
          [100000002, 'Lê Thị Hai', '', '', 'Nữ'],
        ],
      },
      {
        name: '03_Policies',
        headers: POLICY_HEADERS,
        rows: [policy('100000001', '1000000001', FC)],
      },
    ]);
    expect(sheetOf('02_Clients')).toMatchObject({
      inserted: 2,
      warnings: 1,
      rejected: 0,
    });
    expect(problems).toContainEqual(
      expect.objectContaining({ code: 'padded_key', severity: 'warning' }),
    );

    expect(await codesOf(await list(fc))).toEqual(['0100000002', '1000000001']);
    const stored = await connection
      .collection('clients')
      .findOne({ successCode: '1000000001' });
    expect(
      stored?.agentLinks.map((link: { source: string }) => link.source).sort(),
    ).toEqual(['CLIENTS_SHEET', 'POLICY_HOLDER', 'POLICY_INSURED']);
    expect(stored?.ownerAgentCodes).toEqual([FC]);

    // CUS-7, changed 15/12/2026: a line manager starts from their own book and asks for the line
    expect(await codesOf(await list(um))).toEqual([]);
    expect(await codesOf(await list(um, { agents: 'ALL' }))).toEqual([
      '0100000002',
      '1000000001',
    ]);
    expect(await codesOf(await list(um, { agents: FC }))).toEqual([
      '0100000002',
      '1000000001',
    ]);
    // Admin sees every client (phones masked), by owner too
    const admin = await as('admin');
    expect(await codesOf(await list(admin, { agents: FC }))).toEqual([
      '0100000002',
      '1000000001',
    ]);
    // Decided 29/11/2026: the director starts from every client of the GA; MINE is their own book
    expect(await codesOf(await list(head))).toEqual([
      '0100000002',
      '1000000001',
    ]);
    expect(await codesOf(await list(head, { agents: 'MINE' }))).toEqual([]);
    expect(await codesOf(await list(head, { agents: 'ALL' }))).toEqual([
      '0100000002',
      '1000000001',
    ]);

    const row = (await list(fc, { q: 'Trần' })).items[0];
    expect(row).toMatchObject({
      id: await clientIdOf('1000000001'),
      tier: 'Bạc',
      activePolicies: 1,
      nextDue: '2099-06-01',
      agents: [{ agentCode: FC, name: 'Tư vấn viên 1' }],
    });
    // Decided 30/11/2026: the verified check reaches the list (its rule: hasBasicFacts)
    expect(typeof row.verified).toBe('boolean');
  });

  it("CUS-4 + CUS-7 (decided 06/12/2026): a manager's client sheet makes the clients theirs; the FC below sees nothing", async () => {
    await importFile(um, [
      {
        name: '02_Clients',
        headers: [...CLIENT_HEADERS, 'Điện thoại di động'],
        rows: [['1000000009', 'Khách Của Nhóm', '', '', '', '0912600009']],
      },
    ]);
    // Whoever imports customer data owns it: a manager's sheet links the clients as their own
    const stored = await connection
      .collection('clients')
      .findOne({ successCode: '1000000009' });
    expect(stored?.agentLinks).toEqual([
      expect.objectContaining({ agentCode: UM, source: 'CLIENTS_SHEET' }),
    ]);
    expect(stored?.ownerAgentCodes).toEqual([UM]);
    expect(await codesOf(await list(um))).toContain('1000000009');
    expect((await open(um, '1000000009')).body.client.phone).toBe('0912600009');
    // PDP-3 (changed 09/12/2026 and 15/12/2026): the director and Admin see every client's number
    for (const viewer of [head, await as('admin')])
      expect((await open(viewer, '1000000009')).body.client.phone).toBe(
        '0912600009',
      );
    // The FC below sees nothing of it
    await open(fc, '1000000009', 404);
  });

  it("section 12.2 (decided 13/12/2026): a FC's file never takes or changes another agent's client and writes its policies under the FC; a product of a policy outside scope is refused", async () => {
    // The GA puts a policy and client on the peer FC in another branch. Only an uploader without
    // an agent code keeps the file's agents, and links no client to themselves
    await withoutAgentCode(demoEmail(1, 'head'), () =>
      importFile(head, [
        {
          name: '02_Clients',
          headers: [...CLIENT_HEADERS, 'Điện thoại di động'],
          rows: [['2000000001', 'Khách Nhánh Khác', '', '', '', '0912700001']],
        },
        {
          name: '03_Policies',
          headers: POLICY_HEADERS,
          rows: [policy('200000001', '2000000001', PEER)],
        },
      ]),
    );
    const clientOf = (code: string) =>
      connection.collection('clients').findOne({ successCode: code });
    const held = await clientOf('2000000001');
    expect(
      held?.agentLinks.map((link: { agentCode: string }) => link.agentCode),
    ).toEqual([PEER, PEER]);
    expect(held?.ownerAgentCodes).toEqual([PEER]);
    await open(fc, '2000000001', 404);

    const { problems } = await importFile(fc, [
      {
        name: '02_Clients',
        headers: CLIENT_HEADERS,
        rows: [['2000000001', 'Đổi Tên', '', '', '']],
      },
      {
        // The file names the peer as the agent; the policy is the FC's all the same
        name: '03_Policies',
        headers: POLICY_HEADERS,
        rows: [policy('200000002', '2000000002', PEER)],
      },
      {
        name: '04_Policy_Products',
        headers: ['Số HĐBH', 'product_code', 'product_role'],
        rows: [['200000001', 'P001', 'Chính']],
      },
    ]);
    // Decided 13/12/2026 (owner): each agent manages only their own data. The peer's client row is
    // refused, so the FC neither owns nor changes it, and its contact data stays with the peer
    expect(problems.map((item) => [item.sheet, item.code])).toEqual([
      ['02_Clients', 'client_of_other_agent'],
      ['04_Policy_Products', 'policy_not_found'],
    ]);
    const kept = await clientOf('2000000001');
    expect(kept?.name).toBe('Khách Nhánh Khác');
    expect(kept?.ownerAgentCodes).toEqual([PEER]);
    expect(
      kept?.agentLinks.map((link: { agentCode: string }) => link.agentCode),
    ).toEqual([PEER, PEER]);
    await open(fc, '2000000001', 404);
    // PDP-3 (changed 09/12/2026 and 15/12/2026): the director and Admin see the number
    for (const viewer of [head, await as('admin')])
      expect((await open(viewer, '2000000001')).body.client.phone).toBe(
        '0912700001',
      );
    // CUS-5: the peer is outside the UM's line (15/12/2026), so the UM does not see the client
    await open(um, '2000000001', 404);
    const policyOf = (policyNo: string) =>
      connection.collection('policies').findOne({ policyNo });
    expect((await policyOf('200000002'))?.currentAgentCodes).toEqual([FC]);
    expect((await clientOf('2000000002'))?.ownerAgentCodes).toEqual([FC]);
    // The peer's policy is untouched: no product came in
    const peers = await policyOf('200000001');
    expect(peers?.currentAgentCodes).toEqual([PEER]);
    expect(peers?.products ?? []).toEqual([]);

    // Changed 11/12/2026: the tree permission is no longer granted below the director, so a FC
    // without an agent code cannot import client sheets at all (AGT-4); out_of_scope stays covered
    // by the plan's unit tests
  });

  it("CUS-7 (decided 13/12/2026): a manager's file writes no application or product line of their line", async () => {
    const { problems } = await importFile(um, [
      {
        name: '05_Applications',
        headers: [
          'Số HSYCBH',
          'Mã đại lý',
          'Mã KH',
          'Bên mua BH',
          'Ngày tạo hồ sơ',
          'Tình trạng',
        ],
        rows: [
          [
            '900000131',
            FC,
            '3100000131',
            'Khách Của FC',
            '01/12/2026',
            'Đang chờ NB xử lý',
          ],
        ],
      },
    ]);
    expect(problems.map((item) => [item.sheet, item.code])).toEqual([
      ['05_Applications', 'out_of_scope'],
    ]);
    expect(
      await connection
        .collection('applications')
        .findOne({ applicationNo: '900000131' }),
    ).toBeNull();
  });

  it('IMP-16 + IMP-17 + CUS-12: a GA file from a director without an agent code splits a policy, then moves it; history keeps every change (IMP-21)', async () => {
    // Decided 06/12/2026: an uploader with an agent code owns every policy of their file, so only
    // one without a code still sends the GA's full set of agents
    const asGa = (sheets: SheetInput[]) =>
      withoutAgentCode(demoEmail(1, 'head'), () => importFile(head, sheets));
    const split = await asGa([
      {
        name: '03_Policies',
        headers: POLICY_HEADERS,
        rows: [
          policy('300000001', '3000000001', FC, { split: '60%' }),
          policy('300000001', '3000000001', PEER, { split: '40%' }),
          policy('300000002', '3000000002', FC, { split: '50%' }),
        ],
      },
    ]);
    expect(split.problems).toEqual([
      expect.objectContaining({ row: 4, code: 'split_total' }),
    ]);
    // CUS-8: both agents of a split policy see it with every share
    for (const agent of [fc, head]) {
      const { body } = await open(agent, '3000000001');
      expect(body.policies[0].agents).toEqual([
        expect.objectContaining({
          agentCode: FC,
          splitPercent: 60,
          isServicing: true,
        }),
        expect.objectContaining({
          agentCode: PEER,
          splitPercent: 40,
          isServicing: false,
        }),
      ]);
    }

    const moved = await asGa([
      {
        name: '03_Policies',
        headers: POLICY_HEADERS,
        rows: [
          policy('300000001', '3000000001', PEER, {
            split: '100%',
            status: 'Mất hiệu lực',
          }),
        ],
      },
    ]);
    expect(moved.problems).toEqual([
      expect.objectContaining({
        code: 'servicing_changed',
        severity: 'warning',
      }),
    ]);
    // The FC's link to this client came only from the policy, so the client leaves their book
    await open(fc, '3000000001', 404);
    const stored = await connection
      .collection('policies')
      .findOne({ policyNo: '300000001' });
    expect(stored?.currentAgentCodes).toEqual([PEER]);
    expect(
      stored?.agents.find(
        (agent: { agentCode: string }) => agent.agentCode === FC,
      ).endedAt,
      // Stored as JSON, so the end date reads back as ISO text
    ).toEqual(expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/));

    const changes = await connection
      .collection('recordChanges')
      .find({ entity: 'policy', entityKey: '300000001' })
      .toArray();
    expect(
      changes.map((item) => [item.field, item.oldValue, item.newValue]),
    ).toEqual(
      expect.arrayContaining([
        ['status', 'Đang hiệu lực', 'Mất hiệu lực'],
        ['agents', `${FC}:60;${PEER}:40`, `${PEER}:100`],
      ]),
    );
    expect(changes).toHaveLength(2);
  });

  it('CUS-9 + CUS-5: opening a client is audited; Marketing and Admin have no client book; GA-2 gets 404 (TEN-7)', async () => {
    await open(fc, '1000000001', 200);
    expect(
      await connection.collection('auditEvents').countDocuments({
        action: 'VIEW_CLIENT',
        entityId: await clientIdOf('1000000001'),
      }),
    ).toBeGreaterThan(0);

    // Changed 27/11/2026: Admin has a client book of every client, without phones
    const admin = await as('admin');
    await admin.get(`${API}/clients`).expect(200);
    await open(admin, '1000000001', 200);
    const head2 = await as('head', 2);
    await open(head2, '1000000001', 404);
    expect(await codesOf(await list(head2, { agents: 'ALL' }))).not.toContain(
      '1000000001',
    );
    // Not an id at all
    await fc.get(`${API}/clients/123`).expect(400);
  });

  it('CUS-14 (decided 25/11/2026): search by name, policy number or phone digits, not by client code; filter by tier', async () => {
    expect(
      await codesOf(await list(head, { agents: 'ALL', q: 'tran van' })),
    ).toEqual(['1000000001']);
    // A policy number lists the people on that policy
    expect(
      await codesOf(await list(head, { agents: 'ALL', q: '100000001' })),
    ).toEqual(['1000000001']);
    // The client code itself finds nothing
    expect(
      (await list(head, { agents: 'ALL', q: '1000000009' })).items,
    ).toEqual([]);
    expect(
      await codesOf(await list(head, { agents: 'ALL', tier: 'Bạc' })),
    ).toEqual(['1000000001']);
    await head.get(`${API}/clients`).query({ tier: 'Đồng' }).expect(400);
    await head.get(`${API}/clients`).query({ agents: 'abc' }).expect(400);
  });

  describe('the client file (decided 03/12/2026)', () => {
    const CONTACT_HEADERS = [
      'Mã Khách Hàng',
      'Bên Mua BH',
      'Điện thoại di động',
      'Email',
      'Điện Thoại Nhà',
      'Địa Chỉ',
      'thông tin chăm sóc',
      'Thời gian đăng ký eKYC',
    ];

    it('CUS-3 (changed 03/12/2026): a file fills the contact data a client lacks and never replaces it', async () => {
      const first = await importFile(fc, [
        {
          name: '02_Clients',
          headers: CONTACT_HEADERS,
          rows: [
            [
              '3000000001',
              'Khách Có Liên Hệ',
              '0912300001',
              'dau@example.com',
              '',
              'Số 1 Hà Nội',
              'Gọi buổi tối',
              // A9: a date alone is a date-time at 00:00
              '02/12/2026',
            ],
          ],
        },
        {
          name: '03_Policies',
          headers: POLICY_HEADERS,
          // Decided 06/12/2026: policy 300000001 is the peer's now (above), so a FC file cannot take
          // it; the FC's own policy of this client
          rows: [policy('300000009', '3000000001', FC)],
        },
      ]);
      expect(first.preview.errorsTotal).toBe(0);
      const id = await clientIdOf('3000000001');
      expect(
        (await fc.get(`${API}/clients/${id}`).expect(200)).body.client,
      ).toMatchObject({
        phone: '0912300001',
        email: 'dau@example.com',
        address: 'Số 1 Hà Nội',
      });
      // The agent types a new number and email; a later file brings other ones and a home phone
      await fc
        .patch(`${API}/clients/${id}`)
        .send({ phone: '0912300002', email: 'tay@example.com' })
        .expect(204);
      await importFile(fc, [
        {
          name: '02_Clients',
          headers: CONTACT_HEADERS,
          rows: [
            [
              '3000000001',
              'Khách Có Liên Hệ',
              '0912300009',
              'sau@example.com',
              '02438000001',
              'Số 9 Hà Nội',
              'Gọi buổi sáng',
              '',
            ],
          ],
        },
      ]);
      const { body } = await fc.get(`${API}/clients/${id}`).expect(200);
      expect(body.client).toMatchObject({
        phone: '0912300002',
        email: 'tay@example.com',
        homePhone: '02438000001',
        address: 'Số 1 Hà Nội',
        // Not contact data: the newer file wins, as for every other column
        careInfo: 'Gọi buổi sáng',
        successCode: '3000000001',
      });
      expect(body.client.ekycRegisteredAt).toBe('2026-12-01T17:00:00.000Z');
    });

    it('PDP-3 (changed 15/12/2026): Admin sees the contact data but not the care note; the history is masked', async () => {
      const id = await clientIdOf('3000000001');
      // The director sees every client's contact data, the care note included
      expect(
        (await head.get(`${API}/clients/${id}`).expect(200)).body.client,
      ).toMatchObject({
        phone: '0912300002',
        email: 'tay@example.com',
        homePhone: '02438000001',
        address: 'Số 1 Hà Nội',
        careInfo: 'Gọi buổi sáng',
        successCode: '3000000001',
      });
      const { body } = await (
        await as('admin')
      )
        .get(`${API}/clients/${id}`)
        .expect(200);
      // Decided 15/12/2026 (owner): Admin sees every client's contact data, not its care note
      expect(body.client).toMatchObject({
        phone: '0912300002',
        email: 'tay@example.com',
        homePhone: '02438000001',
        address: 'Số 1 Hà Nội',
        careInfo: '**********',
        successCode: '3000000001',
      });
      // The body holds the history tab too: it never shows contact data or the care note
      expect(JSON.stringify(body.history)).not.toMatch(
        /0912300002|tay@example|Gọi buổi/,
      );
      expect(JSON.stringify(body)).not.toMatch(/Gọi buổi/);
      expect(
        (await fc.get(`${API}/clients/${id}`).expect(200)).body.client.careInfo,
      ).toBe('Gọi buổi sáng');
      // PDP-9: the history of a contact field never holds the value in clear
      const { rows } = await ownerDb().query<{
        old_value: string | null;
        new_value: string | null;
      }>(
        `SELECT old_value, new_value FROM record_changes
          WHERE entity_key IN ($1, '3000000001') AND field IN ('phone', 'email', 'homePhone', 'address', 'careInfo')`,
        [id],
      );
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows)
        for (const value of [row.old_value, row.new_value])
          // A file's change is '***', a change by hand the masked phone
          expect([null, '***', '**********']).toContain(value);
    });

    it('the contract list goes in as the 02_Clients and 03_Policies the import screen builds from it', async () => {
      // frontend/src/lib/contractFile.ts: the owner's part once per client, a policy per row with
      // the FC of the file as its agent; the Excel row numbers of the file are kept
      const { preview, problems, sheetOf } = await importFile(fc, [
        {
          name: '02_Clients',
          headers: [
            'Mã Khách Hàng',
            'Bên Mua BH',
            'Điện thoại di động',
            'Nhóm Khách Hàng',
            'Tổng HĐ còn hiệu lực',
            'Tổng HĐ mất hiệu lực',
            'Ngày Sinh',
            'Giới Tính',
            'Tình Trạng Hôn Nhân',
            'Email',
            'Điện Thoại Nhà',
            'Địa Chỉ',
            'Sử dụng D-Connect',
            'Thời gian đăng nhập D-Connect gần nhất',
            'Đăng ký eKYC',
            'Thời gian đăng ký eKYC',
            'thông tin chăm sóc',
          ],
          rows: [
            [
              '4000000001',
              'NGUYỄN THỊ MẪU',
              '0912400001',
              'Vàng',
              2,
              0,
              '12/05/1985',
              'Nữ',
              'Đã kết hôn',
              'mau@example.com',
              '',
              'Hà Nội',
              'Có',
              '01/12/2026',
              'Có',
              '02/12/2026',
              'Thích gọi buổi tối',
            ],
          ],
        },
        {
          name: '03_Policies',
          headers: [
            'Số HĐBH',
            'Mã KH BMBH',
            'Bên mua BH',
            'NĐBH chính',
            'Tình trạng',
            'Ngày hiệu lực',
            'Ngày đáo hạn',
            'Tỉ lệ chia',
            'Định kỳ đóng phí',
            'Phí dự tính định kỳ',
            'Phí định kỳ/cơ bản định kỳ',
            'Đã có người thụ hưởng',
            'Mã đại lý',
          ],
          rows: [
            [
              // IMP-6: Excel kept the number of the file without its leading zeros
              8305501,
              '4000000001',
              'NGUYỄN THỊ MẪU',
              'Nguyễn Thị Mẫu',
              'Đang hiệu lực',
              '29/09/2026',
              '29/09/2095',
              '100%',
              'Năm',
              22252000,
              22252000,
              'Có',
              FC,
            ],
            [
              '400000002',
              '4000000001',
              'NGUYỄN THỊ MẪU',
              'Con Mẫu',
              'Đang hiệu lực',
              '01/01/2026',
              '01/01/2046',
              '100%',
              'Năm',
              5000000,
              5000000,
              '',
              FC,
            ],
          ],
        },
      ]);
      expect(preview.errorsTotal).toBe(0);
      expect(problems).toContainEqual(
        expect.objectContaining({ code: 'padded_key', severity: 'warning' }),
      );
      expect(sheetOf('02_Clients')).toMatchObject({ inserted: 1 });
      expect(sheetOf('03_Policies')).toMatchObject({ inserted: 2 });
      const id = await clientIdOf('4000000001');
      const { body } = await fc.get(`${API}/clients/${id}`).expect(200);
      expect(body.client).toMatchObject({
        successCode: '4000000001',
        phone: '0912400001',
        email: 'mau@example.com',
        address: 'Hà Nội',
        careInfo: 'Thích gọi buổi tối',
        usesDconnect: true,
        tier: 'Vàng',
      });
      expect(
        body.policies.map((item: { policyNo: string }) => item.policyNo).sort(),
      ).toEqual(['008305501', '400000002']);
    });

    it("IMP-16 (decided 03/12/2026): a contract list is one agent's file even when a director without an agent code uploads it", async () => {
      await withoutAgentCode(demoEmail(1, 'head'), async () => {
        // A GA file sets the full split of a shared policy
        const full = await importFile(head, [
          {
            name: '03_Policies',
            headers: POLICY_HEADERS,
            rows: [
              policy('300000051', '3000000051', FC, { split: '60%' }),
              policy('300000051', '3000000051', PEER, { split: '40%' }),
            ],
          },
        ]);
        expect(full.preview.errorsTotal).toBe(0);

        // The FC's contract list holds only their share; as a GA file it would be refused
        const own = [
          policy('300000051', '3000000051', FC, { split: '60%' }),
          policy('300000052', '3000000052', FC, { split: '50%' }),
        ];
        const asGaFile = await importFile(
          head,
          [{ name: '03_Policies', headers: POLICY_HEADERS, rows: own }],
          false,
        );
        expect(asGaFile.problems).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ code: 'split_total' }),
          ]),
        );
        const asList = await importFile(
          head,
          [{ name: '03_Policies', headers: POLICY_HEADERS, rows: own }],
          true,
          FC,
        );
        expect(asList.problems).toEqual([]);
        expect(asList.sheetOf('03_Policies')).toMatchObject({ inserted: 1 });
      });

      // The other agent of the shared policy stays (IMP-17 ends agents only for a full set)
      const shared = await connection
        .collection('policies')
        .findOne({ policyNo: '300000051' });
      expect(
        [...(shared?.currentAgentCodes ?? [])].sort((x: string, y: string) =>
          x.localeCompare(y),
        ),
      ).toEqual([FC, PEER].sort((x, y) => x.localeCompare(y)));
      const half = await connection
        .collection('policies')
        .findOne({ policyNo: '300000052' });
      expect(half?.currentAgentCodes).toEqual([FC]);
    });

    it('IMP-16 + IMP-17 (decided 06/12/2026): a director with an agent code owns the contract list they upload, but not a policy other agents hold', async () => {
      // The file is the FC's contract list, but whoever imports customer data owns it: every row
      // goes under the director, whatever agent the file or the screen names. A policy the FC and
      // the peer hold stays theirs (decided 06/12/2026, option b)
      const { problems, sheetOf } = await importFile(
        head,
        [
          {
            name: '03_Policies',
            headers: POLICY_HEADERS,
            rows: [
              policy('300000051', '3000000051', FC, { split: '60%' }),
              policy('300000053', '3000000053', FC, { split: '50%' }),
            ],
          },
        ],
        true,
        FC,
      );
      expect(problems.map((problem) => [problem.row, problem.code])).toEqual([
        [2, 'policy_of_other_agent'],
      ]);
      expect(sheetOf('03_Policies')).toMatchObject({ inserted: 1, updated: 0 });

      const shared = await connection
        .collection('policies')
        .findOne({ policyNo: '300000051' });
      expect(
        (
          (shared?.agents ?? []) as {
            agentCode: string;
            splitPercent?: number;
            endedAt?: unknown;
          }[]
        )
          .filter((agent) => !agent.endedAt)
          .map((agent) => [agent.agentCode, agent.splitPercent]),
      ).toEqual([
        [FC, 60],
        [PEER, 40],
      ]);
      const mine = await connection
        .collection('policies')
        .findOne({ policyNo: '300000053' });
      expect(mine?.currentAgentCodes).toEqual([HEAD]);
      // The holder of the director's new policy is the director's client, and only theirs
      expect(
        (
          await connection
            .collection('clients')
            .findOne({ successCode: '3000000053' })
        )?.ownerAgentCodes,
      ).toEqual([HEAD]);
      await open(fc, '3000000053', 404);
      // TEN-7: another GA sees none of it
      await open(await as('head', 2), '3000000053', 404);
    });
  });
});
