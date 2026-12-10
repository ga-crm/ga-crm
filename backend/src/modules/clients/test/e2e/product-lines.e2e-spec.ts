import type { INestApplication } from '@nestjs/common';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { confirmImport } from '../../../../../test/support/imports.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const POLICY = '730000001';
const OTHERS = '730000002';
const CODE = '0073000001';
const PHONE = '0912730001';
const MASKED = '**********';
const MAIN = 'Liên kết đơn vị Thử Nghiệm Thịnh Vượng';
const RIDER = 'Bảo Hiểm Hỗ Trợ Viện Phí Thử Nghiệm';
const HEADERS = [
  'Số HĐBH',
  'Mã Khách Hàng',
  'Bên mua BH',
  'NĐBH chính',
  'Điện thoại di động',
  'STT SP',
  'Loại sản phẩm',
  'Tên sản phẩm',
  'Người được BH của sản phẩm',
  'Số tiền bảo hiểm',
  'Phí định kỳ/cơ bản định kỳ',
  'Tình trạng sản phẩm',
];
type Agent = ReturnType<typeof request.agent>;
interface Page {
  items: {
    policyNo: string;
    holderClientId: string | null;
    canEdit: boolean;
    holderName: string;
    holderCode: string;
    phone: string | null;
    lines: {
      lineNo: number | null;
      productCode: string | null;
      productName: string;
      insuredName: string;
      active: boolean;
    }[];
  }[];
  total: number;
  lines: number;
  activeLines: number;
  types: { type: string; count: number }[];
}

/** Decided 07/12/2026: the insurer's product file, matched with the client list by policy number. */
describe('Products on customers’ policies (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let um: Agent;
  let head2: Agent;
  let admin: Agent;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const list = async (agent: Agent, query: Record<string, string> = {}) =>
    (
      await agent
        .get(`${API}/clients/product-lines`)
        .query({ q: '7300', ...query })
        .expect(200)
    ).body as Page;
  const send = async (agent: Agent, rows: unknown[][]) => {
    const { id } = (
      await agent
        .post(`${API}/imports`)
        .send({
          fileName: 'SanPhamBH.xlsx',
          kind: 'SUCCESS',
          scope: 'CLIENTS',
          sheets: [{ name: '04_Policy_Products', headers: HEADERS }],
        })
        .expect(201)
    ).body as { id: string };
    await agent
      .post(`${API}/imports/${id}/rows`)
      .send({
        sheet: '04_Policy_Products',
        rows: rows.map((c, index) => ({ r: index + 3, c })),
      })
      .expect(200);
    await agent.post(`${API}/imports/${id}/validate`).expect(200);
    const problems = (
      await agent.get(`${API}/imports/${id}/errors`).expect(200)
    ).body.items as { row: number; code: string }[];
    const done = (await confirmImport(agent, id, head)).body as {
      sheets: { inserted: number; updated: number }[];
    };
    return { problems, counts: done.sheets[0] };
  };
  const row = (
    stt: number,
    type: string,
    name: string,
    patch: Partial<Record<number, unknown>> = {},
  ) =>
    Object.assign(
      [
        POLICY,
        CODE,
        'KHÁCH SẢN PHẨM',
        'Khách Sản Phẩm',
        912730001,
        stt,
        type,
        name,
        'Khách Sản Phẩm',
        500000000,
        1000000,
        'Đang hiệu lực',
      ],
      patch,
    );
  const FILE = [
    row(1, 'BẢO HIỂM CHÍNH', MAIN),
    row(2, 'BẢO HIỂM BỔ SUNG', RIDER, {
      8: 'Con Của Khách',
      9: 'Chi tiết theo điều khoản Hợp đồng',
      11: 'Hết hiệu lực',
    }),
  ];

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, um, head2, admin] = await Promise.all([
      as('head'),
      as('fc'),
      as('um'),
      as('head', 2),
      as('admin'),
    ]);
    const add = (
      agent: Agent,
      policyNo: string,
      successCode: string,
      name: string,
    ) =>
      agent
        .post(`${API}/clients`)
        .send({
          policyNo,
          successCode,
          name,
          role: 'PO',
          policy: { status: 'Đang hiệu lực', insuredName: name },
        })
        .expect(201);
    await add(fc, POLICY, CODE, 'Khách Sản Phẩm');
    await add(um, OTHERS, '0073000002', 'Khách Của Trưởng Nhóm');
    // TEN-7: the same policy number in another GA
    await add(head2, POLICY, CODE, 'Khách GA Hai');
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('imports by policy number and "STT SP"; the file again adds nothing', async () => {
    const first = await send(head, FILE);
    expect(first.problems).toEqual([]);
    expect(first.counts).toMatchObject({ inserted: 2, updated: 0 });
    const again = await send(head, FILE);
    expect(again.counts).toMatchObject({ inserted: 0, updated: 0 });
    const page = await list(fc);
    expect(page).toMatchObject({ total: 1, lines: 2, activeLines: 1 });
    expect(page.items[0]).toMatchObject({
      policyNo: POLICY,
      holderCode: CODE,
      // CUS-3: the holder had no phone
      phone: PHONE,
      lines: [
        {
          lineNo: 1,
          productName: MAIN,
          active: true,
          sumAssuredVnd: 500000000,
          premiumVnd: 1000000,
        },
        {
          lineNo: 2,
          insuredName: 'Con Của Khách',
          active: false,
          sumAssuredVnd: null,
          sumAssuredNote: 'Chi tiết theo điều khoản Hợp đồng',
        },
      ],
    });
  });

  it("refuses a policy the CRM lacks; the client's own page shows the products", async () => {
    const refused = await send(head, [
      row(1, 'BẢO HIỂM CHÍNH', MAIN, { 0: '730000099' }),
    ]);
    expect(refused.problems.map((item) => [item.row, item.code])).toEqual([
      [3, 'product_policy_missing'],
    ]);
    const id = (await list(fc)).items[0].holderClientId;
    const detail = (await fc.get(`${API}/clients/${id}`).expect(200)).body as {
      policies: { mainSumAssuredVnd: number; products: object[] }[];
    };
    expect(detail.policies[0]).toMatchObject({
      mainSumAssuredVnd: 500000000,
      products: [
        {
          lineNo: 1,
          productCode: null,
          productName: MAIN,
          productType: 'BẢO HIỂM CHÍNH',
          active: true,
        },
        { lineNo: 2, productName: RIDER, active: false },
      ],
    });
  });

  it('filters by type, state and name without marks; types are counted before the filters', async () => {
    expect(
      (await list(fc, { type: 'BẢO HIỂM CHÍNH' })).items[0].lines.map(
        (line) => line.lineNo,
      ),
    ).toEqual([1]);
    expect(
      (await list(fc, { state: 'ended' })).items[0].lines.map(
        (line) => line.lineNo,
      ),
    ).toEqual([2]);
    expect((await list(fc, { state: 'active' })).lines).toBe(1);
    const byName = await list(fc, { q: 'vien phi thu nghiem' });
    expect(byName.items[0].lines.map((line) => line.productName)).toEqual([
      RIDER,
    ]);
    expect((await list(fc, { q: 'con cua khach' })).lines).toBe(1);
    expect((await list(fc, { state: 'ended' })).types).toEqual([
      { type: 'BẢO HIỂM BỔ SUNG', count: 1 },
      { type: 'BẢO HIỂM CHÍNH', count: 1 },
    ]);
  });

  it('IMP-11: the template has the columns of the file, codes as text, for whoever imports', async () => {
    const res = await fc
      .get(`${API}/clients/product-lines/template.xlsx`)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    const cells = (row: number) =>
      HEADERS.map((_, index) => sheet.getRow(row).getCell(index + 1).value);
    expect(cells(1)).toEqual(HEADERS);
    expect(cells(2).slice(0, 2)).toEqual(['000000123', '0000000001']);
    await request(app.getHttpServer())
      .get(`${API}/clients/product-lines/template.xlsx`)
      .expect(401);
  });

  it('decided 09/12/2026: a catalogue file gives codes by type and name to the products customers have, in every GA', async () => {
    const COMPANION = 'SONG HÀNH BẢO VỆ';
    // The same name twice on the policy, as the main product and beside it
    await send(head, [...FILE, row(3, COMPANION, MAIN)]);
    await send(head2, [
      row(1, 'BẢO HIỂM CHÍNH', MAIN, { 2: 'Khách GA Hai', 3: 'Khách GA Hai' }),
    ]);
    const save = async (agent: Agent) =>
      (
        await agent
          .post(`${API}/platform/products`)
          .send({
            fromFile: true,
            rows: [
              {
                productCode: 'BHC-TN',
                productName: MAIN,
                productRole: 'Chính',
                productType: 'BẢO HIỂM CHÍNH',
              },
              {
                productCode: 'SH-TN',
                productName: MAIN,
                productRole: 'Bổ trợ',
                productType: COMPANION,
              },
              {
                productCode: 'BS-TNVP',
                productName: RIDER.toUpperCase(),
                productRole: 'Bổ trợ',
                productType: 'BẢO HIỂM BỔ SUNG',
              },
            ],
          })
          .expect(200)
      ).body as object;
    // Only the director's own GA is counted for them
    expect(await save(head)).toEqual({ inserted: 3, updated: 0, linked: 3 });
    const codes = async (agent: Agent) =>
      (await list(agent)).items[0].lines.map((line) => line.productCode);
    expect(await codes(fc)).toEqual(['BHC-TN', 'BS-TNVP', 'SH-TN']);
    expect(await codes(head2)).toEqual(['BHC-TN']);
    // Again changes nothing, and the product file keeps the codes
    expect(await save(head)).toEqual({ inserted: 0, updated: 3, linked: 0 });
    expect((await send(head, FILE)).counts).toMatchObject({
      inserted: 0,
      updated: 0,
    });
    expect(await codes(fc)).toEqual(['BHC-TN', 'BS-TNVP', 'SH-TN']);
    // AUD-3 + TEN-3: each GA's log has it; another GA's does not name the director
    const { rows } = await ownerDb().query<{ named: boolean; linked: number }>(
      `SELECT user_id IS NOT NULL AS named, (meta->>'linked')::int AS linked
       FROM audit_events WHERE entity = 'policy_product' ORDER BY linked`,
    );
    expect(rows).toEqual([
      { named: false, linked: 1 },
      { named: true, linked: 3 },
    ]);
  });

  it('CUS-8 + TEN-7: how many customers use each product, of the policies the viewer sees', async () => {
    const usage = async (agent: Agent) =>
      (
        (await agent.get(`${API}/clients/product-lines/usage`).expect(200))
          .body as { items: object[] }
      ).items;
    // The rider ended, so nobody uses it
    const both = [
      { productCode: 'BHC-TN', clients: 1, activeLines: 1 },
      { productCode: 'SH-TN', clients: 1, activeLines: 1 },
    ];
    expect(await usage(fc)).toEqual(both);
    expect(await usage(head)).toEqual(both);
    expect(await usage(um)).toEqual([]);
    expect(await usage(head2)).toEqual([both[0]]);
    await request(app.getHttpServer())
      .get(`${API}/clients/product-lines/usage`)
      .expect(401);
  });

  it('CUS-8 + PDP-3 (changed 09/12/2026): the director sees the products with the phone, Admin without it; a line manager and another GA see nothing (TEN-7)', async () => {
    expect((await list(head)).items[0]).toMatchObject({
      policyNo: POLICY,
      phone: PHONE,
    });
    const byAdmin = await list(admin);
    expect(byAdmin.items[0]).toMatchObject({ policyNo: POLICY, phone: MASKED });
    expect(JSON.stringify(byAdmin)).not.toContain(PHONE);
    // A number never finds a customer whose phone the searcher cannot see
    expect((await list(admin, { q: PHONE })).total).toBe(0);
    expect((await list(um)).total).toBe(0);
    expect((await list(head2)).items.map((item) => item.holderName)).toEqual([
      'Khách GA Hai',
    ]);
    await request(app.getHttpServer())
      .get(`${API}/clients/product-lines`)
      .expect(401);
  });

  it("CUS-6 (decided 10/12/2026): the row offers editing to the holder's agent, the director and Admin", async () => {
    expect((await list(fc)).items[0]).toMatchObject({
      policyNo: POLICY,
      canEdit: true,
    });
    expect((await list(head)).items[0]).toMatchObject({
      policyNo: POLICY,
      canEdit: true,
    });
    expect((await list(admin)).items[0]).toMatchObject({
      policyNo: POLICY,
      canEdit: true,
    });
  });

  it("decided 11/12/2026: the director's products file adds lines to another agent's policy, which stays that agent's", async () => {
    const before = (
      await ownerDb().query<{ agent: string }>(
        `SELECT servicing_agent_code AS agent FROM policies WHERE policy_no = $1`,
        [OTHERS],
      )
    ).rows[0].agent;
    const added = await send(head, [
      row(1, 'BẢO HIỂM CHÍNH', MAIN, { 0: OTHERS, 1: '0073000002' }),
    ]);
    expect(added.problems.map((item) => item.code)).not.toContain(
      'policy_of_other_agent',
    );
    const { rows } = await ownerDb().query<{ count: number; agent: string }>(
      `SELECT jsonb_array_length(products) AS count, servicing_agent_code AS agent FROM policies WHERE policy_no = $1`,
      [OTHERS],
    );
    expect(rows[0]).toEqual({ count: 1, agent: before });
  });
});
