import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { confirmImport } from '../../../../../test/support/imports.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
type Agent = ReturnType<typeof request.agent>;
type Cell = string | number | null;

/** Decided 09/12/2026: the "Sản phẩm" sheet joined with "Loại sản phẩm", as the page sends it. */
const HEADERS = [
  'Số HĐBH',
  'STT SP',
  'product_code',
  'Tên sản phẩm',
  'Loại sản phẩm',
  'Mã sản phẩm gốc',
  'Người được BH của sản phẩm',
  'Số tiền bảo hiểm',
  'Phí định kỳ/cơ bản định kỳ',
  'Tình trạng sản phẩm',
];
const MAIN = 'BẢO HIỂM CHÍNH';
const RIDER = 'BẢO HIỂM BỔ SUNG';
const line = (
  policyNo: string,
  no: number,
  code: string,
  name: string,
  type: string,
  rest: Partial<Record<number, Cell>> = {},
): Cell[] =>
  Object.assign(
    [policyNo, no, code, name, type, null, null, 100000000, 1000000, null],
    rest,
  );

interface RequestItem {
  id: string;
  productCode: string;
  requestType: string;
  productName: string | null;
  productType: string | null;
  baseCode: string | null;
  baseName: string | null;
  catalogueName: string | null;
  policyCount: number;
  status: string;
}

/** Decided 09/12/2026 (confirmed 10/12/2026): "Mã sản phẩm chờ duyệt". */
describe('Product code requests (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let admin: Agent;
  let fc: Agent;
  let head2: Agent;
  let fc2: Agent;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const addPolicy = (agent: Agent, policyNo: string, successCode: string) =>
    agent
      .post(`${API}/clients`)
      .send({
        policyNo,
        successCode,
        name: 'Khách Mã Sản Phẩm',
        role: 'PO',
        policy: { status: 'Đang hiệu lực', insuredName: 'Khách Mã Sản Phẩm' },
      })
      .expect(201);
  // Decided 11/12/2026 (owner): the GA director and Admin import the products file, not sales agents
  const importLines = async (agent: Agent, rows: Cell[][], reviewer = head) => {
    const { id } = (
      await agent
        .post(`${API}/imports`)
        .send({
          fileName: 'khach-hang-3-sheet.xlsx',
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
        rows: rows.map((c, index) => ({ r: index + 2, c })),
      })
      .expect(200);
    await agent.post(`${API}/imports/${id}/validate`).expect(200);
    return (await confirmImport(agent, id, reviewer)).body as {
      sheets: {
        name: string;
        inserted: number;
        updated: number;
        rejected: number;
      }[];
    };
  };
  const waiting = async (agent: Agent, status = 'PENDING') =>
    (
      await agent
        .get(`${API}/product-code-requests`)
        .query({ status })
        .expect(200)
    ).body.items as RequestItem[];
  const decide = (agent: Agent, id: string, body: Record<string, unknown>) =>
    agent.post(`${API}/product-code-requests/${id}/decision`).send(body);
  const catalogue = async (code: string) =>
    (
      await ownerDb().query<{
        product_name: string;
        product_role: string;
        product_type: string | null;
        alias_of: string | null;
        rule_status: string;
        active: boolean;
      }>(`SELECT * FROM products WHERE product_code = $1`, [code])
    ).rows[0];
  const linesOf = async (agent: Agent, q: string) =>
    (
      (await agent.get(`${API}/clients/product-lines`).query({ q }).expect(200))
        .body as {
        items: {
          lines: {
            lineNo: number | null;
            productCode: string | null;
            insuredName: string;
          }[];
        }[];
      }
    ).items[0].lines;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, admin, fc, head2, fc2] = await Promise.all([
      as('head'),
      as('admin'),
      as('fc'),
      as('head', 2),
      as('fc', 2),
    ]);
    // Two codes the shared catalogue already has
    await head
      .post(`${API}/platform/products`)
      .send({
        rows: [
          {
            productCode: 'CRQ-BASE',
            productName: 'Gốc Thử',
            productRole: 'Bổ trợ',
            productType: RIDER,
          },
          {
            productCode: 'CRQ-OLD',
            productName: 'Tên Danh Mục',
            productRole: 'Bổ trợ',
            productType: RIDER,
          },
        ],
      })
      .expect(200);
    await addPolicy(fc, '740000001', '0074000001');
    await addPolicy(fc, '740000003', '0074000003');
    await addPolicy(fc2, '740000002', '0074000002');
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it("a file never waits on unknown codes: its lines keep the file's codes, and the codes queue for the GA director and Admin", async () => {
    const done = await importLines(head, [
      line('740000001', 1, 'CRQ-NEW1', 'Sản Phẩm Mới Thử', MAIN),
      line('740000001', 2, 'CRQ-NEW2', 'Bổ Trợ Thế Hệ 2', RIDER, {
        5: 'CRQ-BASE',
        6: 'Người Phụ',
      }),
      // PRD-6, decided 10/12/2026: the same product twice on one policy is two lines
      line('740000001', 3, 'CRQ-NEW2', 'Bổ Trợ Thế Hệ 2', RIDER, {
        5: 'CRQ-BASE',
        6: 'Người Thứ Ba',
      }),
      line('740000001', 4, 'CRQ-OLD', 'Tên Trong File', RIDER),
    ]);
    expect(done.sheets[0]).toMatchObject({ inserted: 4, rejected: 0 });
    expect(await linesOf(fc, '740000001')).toEqual([
      expect.objectContaining({ lineNo: 1, productCode: 'CRQ-NEW1' }),
      expect.objectContaining({
        lineNo: 2,
        productCode: 'CRQ-NEW2',
        insuredName: 'Người Phụ',
      }),
      expect.objectContaining({
        lineNo: 3,
        productCode: 'CRQ-NEW2',
        insuredName: 'Người Thứ Ba',
      }),
      expect.objectContaining({ lineNo: 4, productCode: 'CRQ-OLD' }),
    ]);

    // One notice per import for those who decide, other than who imported the file
    await drainOutbox(app);
    for (const agent of [admin]) {
      const told = (await agent.get(`${API}/notifications`).expect(200)).body
        .items as {
        type: string;
        data: { count?: number };
      }[];
      expect(
        told.filter((item) => item.type === 'PRODUCT_CODES_PENDING'),
      ).toEqual([
        expect.objectContaining({
          data: expect.objectContaining({ count: 3 }),
        }),
      ]);
    }

    const byCode = new Map(
      (await waiting(admin)).map((item) => [item.productCode, item]),
    );
    expect(byCode.get('CRQ-NEW1')).toMatchObject({
      requestType: 'NEW',
      productType: MAIN,
      policyCount: 1,
    });
    expect(byCode.get('CRQ-NEW2')).toMatchObject({
      requestType: 'NEW',
      baseCode: 'CRQ-BASE',
      baseName: 'Gốc Thử',
    });
    expect(byCode.get('CRQ-OLD')).toMatchObject({
      requestType: 'DIFFERENT',
      productName: 'Tên Trong File',
      catalogueName: 'Tên Danh Mục',
    });
    // The file never renames a code the catalogue has
    expect((await catalogue('CRQ-OLD')).product_name).toBe('Tên Danh Mục');
  });

  it('the same file again updates its lines and leaves one request per code', async () => {
    const done = await importLines(head, [
      line('740000001', 1, 'CRQ-NEW1', 'Sản Phẩm Mới Thử', MAIN, {
        8: 1100000,
      }),
    ]);
    expect(done.sheets[0]).toMatchObject({ inserted: 0, updated: 1 });
    const codes = (await waiting(head)).map((item) => item.productCode);
    expect(codes.filter((code) => code === 'CRQ-NEW1')).toHaveLength(1);
  });

  it('decided 11/12/2026: a sales agent cannot import the products file; a client file still carries its lines', async () => {
    const res = await fc
      .post(`${API}/imports`)
      .send({
        fileName: 'SanPhamBH.xlsx',
        kind: 'SUCCESS',
        scope: 'CLIENTS',
        sheets: [{ name: '04_Policy_Products', headers: HEADERS }],
      })
      .expect(403);
    expect(res.body.error).toBe('forbidden');
    await fc
      .post(`${API}/imports`)
      .send({
        fileName: 'khach-hang-3-sheet.xlsx',
        kind: 'SUCCESS',
        scope: 'CLIENTS',
        sheets: [
          { name: '03_Policies', headers: ['Số HĐBH'] },
          { name: '04_Policy_Products', headers: HEADERS },
        ],
      })
      .expect(201);
  });

  it('only products.review decides, and GA-1 never sees or decides the requests of GA-2 (TEN-7)', async () => {
    await fc.get(`${API}/product-code-requests`).expect(403);
    const [first] = await waiting(admin);
    await decide(fc, first.id, { action: 'SKIP' }).expect(403);
    expect(
      (await waiting(head2)).map((item) => item.productCode),
    ).not.toContain(first.productCode);
    await decide(head2, first.id, { action: 'SKIP' }).expect(404);
  });

  it('ADD puts the code in the shared catalogue as a draft; MERGE makes it stand for a code; SKIP keeps the catalogue', async () => {
    const items = new Map(
      (await waiting(admin)).map((item) => [item.productCode, item]),
    );

    await decide(admin, items.get('CRQ-OLD')!.id, { action: 'ADD' }).expect(
      400,
    );
    await decide(admin, items.get('CRQ-OLD')!.id, { action: 'SKIP' }).expect(
      204,
    );
    await decide(admin, items.get('CRQ-OLD')!.id, { action: 'SKIP' }).expect(
      409,
    );
    expect((await catalogue('CRQ-OLD')).product_name).toBe('Tên Danh Mục');

    await decide(admin, items.get('CRQ-NEW1')!.id, {
      action: 'ADD',
      productName: 'Sản Phẩm Mới',
    }).expect(204);
    expect(await catalogue('CRQ-NEW1')).toMatchObject({
      product_name: 'Sản Phẩm Mới',
      product_role: 'Chính',
      product_type: MAIN,
      rule_status: 'DRAFT',
      active: true,
    });

    await decide(head, items.get('CRQ-NEW2')!.id, {
      action: 'MERGE',
      mergeInto: 'NO-SUCH',
    }).expect(400);
    await decide(head, items.get('CRQ-NEW2')!.id, {
      action: 'MERGE',
      mergeInto: 'CRQ-BASE',
    }).expect(204);
    expect(await catalogue('CRQ-NEW2')).toMatchObject({
      alias_of: 'CRQ-BASE',
      active: false,
    });

    expect(await waiting(admin)).toEqual([]);
    expect(
      (await waiting(admin, 'MERGED')).map((item) => item.productCode),
    ).toEqual(['CRQ-NEW2']);
    const { rows } = await ownerDb().query<{ entity_id: string }>(
      `SELECT entity_id FROM audit_events WHERE entity = 'product_code_request'`,
    );
    expect(rows).toHaveLength(3);
  });

  it('a code one GA adds stops waiting in every other GA', async () => {
    await importLines(head2, [
      line('740000002', 1, 'CRQ-SHARED', 'Dùng Chung', RIDER),
    ]);
    await importLines(head, [
      line('740000003', 1, 'CRQ-SHARED', 'Dùng Chung', RIDER),
    ]);
    expect((await waiting(head2)).map((item) => item.productCode)).toContain(
      'CRQ-SHARED',
    );
    const mine = (await waiting(head)).find(
      (item) => item.productCode === 'CRQ-SHARED',
    )!;
    await decide(head, mine.id, { action: 'ADD' }).expect(204);
    expect(
      (await waiting(head2)).map((item) => item.productCode),
    ).not.toContain('CRQ-SHARED');
  });
});
