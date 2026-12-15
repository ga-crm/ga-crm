import type { INestApplication } from '@nestjs/common';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { newClientCode } from '../../../../../test/support/clients.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { CONTRACT_FILE_HEADERS } from '../../contracts/contract-file.constants.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const POLICY = '720000001';
const PHONE = '0912700001';
const MASKED = '**********';
type Agent = ReturnType<typeof request.agent>;
const SECOND = '720000002';
interface Group {
  holderClientId: string | null;
  holderName: string | null;
  canEdit: boolean;
  policyCount: number;
  holder: {
    phone: string | null;
    email: string | null;
    careInfo: string | null;
  } | null;
  policies: { policyNo: string; insuredName: string | null }[];
}

const binary = (
  res: request.Response,
  done: (error: Error | null, body: Buffer) => void,
) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

/** Reads a downloaded client file back: its first sheet, row by row, as text. */
async function sheetOf(body: Buffer): Promise<string[][]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(body as unknown as ArrayBuffer);
  const rows: string[][] = [];
  workbook.worksheets[0].eachRow({ includeEmpty: true }, (row, number) => {
    rows[number - 1] = CONTRACT_FILE_HEADERS.map(
      (_, index) => row.getCell(index + 1).text,
    );
  });
  return rows;
}

/** Decided 03/12/2026: the client list as the insurer's client file, one policy per row. */
describe('Contract list (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let um: Agent;
  let admin: Agent;
  let head2: Agent;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const list = async (agent: Agent, query: Record<string, string> = {}) =>
    (await agent.get(`${API}/clients/contracts`).query(query).expect(200))
      .body as { items: Group[]; total: number };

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
    await fc
      .post(`${API}/clients`)
      .send({
        successCode: newClientCode(),
        policyNo: POLICY,
        role: 'PO',
        name: 'Khách Danh Sách Hợp Đồng',
        phone: PHONE,
        email: 'hopdong@example.com',
        careInfo: 'Gọi buổi tối',
      })
      .expect(201);
    // The same owner buys a second policy
    const { items } = await list(fc, { q: POLICY });
    await fc
      .post(`${API}/clients/${items[0].holderClientId}/policies`)
      .send({
        policyNo: SECOND,
        status: 'Đang hiệu lực',
        insuredName: 'Con Của Khách',
      })
      .expect(201);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('CUS-6 (decided 10/12/2026): a row says whether the viewer may change the client', async () => {
    expect((await list(fc, { q: POLICY })).items[0].canEdit).toBe(true);
    expect((await list(head, { q: POLICY })).items[0].canEdit).toBe(true);
  });

  it('CUS-8: a row per policy owner the viewer sees, with their policies; the contact for the agent of the owner, the director, Admin and the line; the care note for the first two (PDP-3, changed 15/12/2026)', async () => {
    const mine = (await list(fc, { q: POLICY })).items;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      holderName: 'Khách Danh Sách Hợp Đồng',
      holder: {
        phone: PHONE,
        email: 'hopdong@example.com',
        careInfo: 'Gọi buổi tối',
      },
    });
    // PDP-3 (changed 09/12/2026): the director sees every client's contact data
    const byDirector = (await list(head, { q: POLICY })).items;
    expect(byDirector[0].holder).toMatchObject({
      phone: PHONE,
      email: 'hopdong@example.com',
      careInfo: 'Gọi buổi tối',
    });
    // Decided 15/12/2026 (owner): Admin sees the contact data, not the care note (06/12/2026)
    const byAdmin = (await list(admin, { q: POLICY })).items;
    expect(byAdmin[0].holder).toMatchObject({
      phone: PHONE,
      email: 'hopdong@example.com',
      careInfo: MASKED,
    });
    // Decided 15/12/2026: a line manager sees the policies of their line with the contact data,
    // the care note masked; another GA sees nothing (TEN-7)
    const byManager = (await list(um, { q: POLICY })).items;
    expect(byManager[0].holder).toMatchObject({
      phone: PHONE,
      email: 'hopdong@example.com',
      careInfo: MASKED,
    });
    expect(byManager[0].canEdit).toBe(false);
    expect((await list(head2, { q: POLICY })).total).toBe(0);
  });

  it('decided 04/12/2026: an owner of several policies is one row, by their name, with how many they own', async () => {
    // Found by either policy number or by the insured's name: the owner with every policy they own
    for (const q of [SECOND, POLICY, 'con cua khach']) {
      const { items, total } = await list(fc, { q });
      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        holderName: 'Khách Danh Sách Hợp Đồng',
        policyCount: 2,
      });
      expect(items[0].policies.map((policy) => policy.policyNo)).toEqual([
        POLICY,
        SECOND,
      ]);
    }
    // Owners are paged, never split: page 1 of size 1 holds both policies of the first owner
    const all = await list(fc, { pageSize: '1' });
    expect(all.items).toHaveLength(1);
    expect(all.items[0].policyCount).toBe(all.items[0].policies.length);
    const { rows: counted } = await ownerDb().query<{ owners: number }>(
      `SELECT COUNT(DISTINCT COALESCE(holder_client_id::text, policy_no))::int AS owners
         FROM policies WHERE policy_no IN ($1, $2)`,
      [POLICY, SECOND],
    );
    expect(counted[0].owners).toBe(1);
    // Another GA does not find the owner by either number (TEN-7)
    expect((await list(head2, { q: SECOND })).total).toBe(0);
  });

  it('SIG-1 (decided 16/12/2026): the contract list has the tabs of the client list, with their counts', async () => {
    await ownerDb().query(
      `UPDATE policies SET unpaid_premium_vnd = 500000 WHERE policy_no = $1`,
      [SECOND],
    );
    // The owner of a policy with money owed, with every policy they own (a search and a tab both
    // apply to the same policy, so the owner is found by name here)
    const OWNER = 'khach danh sach hop dong';
    expect((await list(fc, { q: POLICY, signal: 'debt' })).total).toBe(0);
    const owed = await list(fc, { q: OWNER, signal: 'debt' });
    expect(owed.total).toBe(1);
    expect(owed.items[0].policies.map((policy) => policy.policyNo)).toEqual([
      POLICY,
      SECOND,
    ]);
    expect((await list(fc, { q: OWNER, signal: 'maturity' })).total).toBe(0);
    // The counts follow the same view: the tab holds the owner
    const counts = (await fc.get(`${API}/clients/contracts/counts`).expect(200))
      .body as Record<string, number>;
    expect(Object.keys(counts).sort()).toEqual(
      ['all', 'birthday', 'debt', 'due', 'lapsed', 'maturity'].sort(),
    );
    expect(counts.debt).toBeGreaterThanOrEqual(1);
    expect(counts.all).toBeGreaterThanOrEqual(counts.debt);
    // A tab the API does not know is refused; another GA finds nothing (TEN-7)
    const refused = await fc
      .get(`${API}/clients/contracts`)
      .query({ signal: 'everything' })
      .expect(400);
    expect(refused.body.error).toBe('invalid_input');
    expect((await list(head2, { q: OWNER, signal: 'debt' })).total).toBe(0);
  });

  it('decided 16/12/2026 (owner, client list layout A): a client row says how many policies are in force of all, the money owed and whether the viewer may change the client', async () => {
    const rows = (
      await fc.get(`${API}/clients`).query({ q: POLICY }).expect(200)
    ).body.items as {
      activePolicies: number;
      totalPolicies: number;
      debtVnd: number;
      canEdit: boolean;
    }[];
    expect(rows[0]).toMatchObject({
      totalPolicies: 2,
      debtVnd: 500000,
      canEdit: true,
    });
    const byManager = (
      await um
        .get(`${API}/clients`)
        .query({ q: POLICY, agents: 'ALL' })
        .expect(200)
    ).body.items as { canEdit: boolean }[];
    expect(byManager[0]?.canEdit).toBe(false);
  });

  it('downloads as the insurer writes the file, audited (PDP-8); the director gets the contact (PDP-3, changed 09/12/2026)', async () => {
    const res = await head
      .get(`${API}/clients/contracts/export.xlsx`)
      .query({ q: POLICY })
      .buffer(true)
      .parse(binary)
      .expect(200)
      .expect('Content-Type', /spreadsheetml/);
    const rows = await sheetOf(res.body as Buffer);
    expect(rows[0][0]).toBe('DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN');
    expect(rows[1][0]).toMatch(/^Ngày báo cáo: \d{2}\/\d{2}\/\d{4}$/);
    expect(rows[2][0]).toBe('FC: Tất cả');
    // The file keeps a policy per row, the owner's details on each
    expect(rows[3][0]).toBe('Tổng số sản phẩm: 1');
    expect(rows[5]).toEqual([...CONTRACT_FILE_HEADERS]);
    const row = Object.fromEntries(
      CONTRACT_FILE_HEADERS.map((name, index) => [name, rows[6][index]]),
    );
    // Decided 10/12/2026: the 30 columns, the owner's email, address and care note among them
    expect(row).toMatchObject({
      STT: '1',
      'Số HĐBH': POLICY,
      'Bên mua BH': 'Khách Danh Sách Hợp Đồng',
      'Điện thoại di động': PHONE,
      Email: 'hopdong@example.com',
      'Lịch sử chăm sóc': 'Gọi buổi tối',
      // Blank fields stay blank
      'Tỉnh/ Thành phố': '',
      'Địa Chỉ': '',
    });
    expect(row['Mã Khách Hàng']).toMatch(/^\d{10}$/);
    // "Tuổi" is no longer a column: the age follows the birth date
    expect(rows[5]).not.toContain('Tuổi');
    const { rows: audits } = await ownerDb().query<{ meta: { file: string } }>(
      `SELECT meta FROM audit_events WHERE action = 'EXPORT' AND entity = 'policy' ORDER BY at DESC LIMIT 1`,
    );
    expect(audits[0]?.meta.file).toBe('contracts');
  });

  it('needs exports.data to download; the template is for whoever imports', async () => {
    await um.get(`${API}/clients/contracts/export.xlsx`).expect(403);
    await fc.get(`${API}/clients/contracts/export.xlsx`).expect(403);
    // Decided 04/12/2026: Admin holds exports.data as the director does. 15/12/2026: with the
    // contact data, the care note masked
    const byAdmin = await admin
      .get(`${API}/clients/contracts/export.xlsx`)
      .query({ q: POLICY })
      .buffer(true)
      .parse(binary)
      .expect(200);
    const adminRows = await sheetOf(byAdmin.body as Buffer);
    expect(
      Object.fromEntries(
        CONTRACT_FILE_HEADERS.map((name, index) => [name, adminRows[6][index]]),
      ),
    ).toMatchObject({
      'Số HĐBH': POLICY,
      'Điện thoại di động': PHONE,
      Email: 'hopdong@example.com',
      'Lịch sử chăm sóc': MASKED,
    });
    expect((byAdmin.body as Buffer).includes(Buffer.from('Gọi buổi tối'))).toBe(
      false,
    );
    const res = await fc
      .get(`${API}/clients/contracts/template.xlsx`)
      .buffer(true)
      .parse(binary)
      .expect(200);
    const rows = await sheetOf(res.body as Buffer);
    expect(rows[5]).toEqual([...CONTRACT_FILE_HEADERS]);
    expect(rows[6][1]).toBe('000000123');
  });

  it('IMP-11: the template of "Nhập tất cả thông tin khách hàng" holds the three sheets, joined by Số HĐBH and Mã sản phẩm (decided 09/12/2026, confirmed 10/12/2026)', async () => {
    const res = await fc
      .get(`${API}/clients/contracts/book-template.xlsx`)
      .buffer(true)
      .parse(binary)
      .expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as unknown as ArrayBuffer);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      'Khách hàng',
      'Sản phẩm',
      'Loại sản phẩm',
      'Hướng dẫn',
    ]);
    const values = (name: string) => {
      const rows: string[][] = [];
      workbook.getWorksheet(name)!.eachRow((row, at) => {
        rows[at - 1] = (row.values as ExcelJS.CellValue[])
          .slice(1)
          .map((cell) =>
            cell === null || cell === undefined ? '' : String(cell),
          );
      });
      return rows;
    };
    const clients = values('Khách hàng');
    expect(clients[5]).toEqual([...CONTRACT_FILE_HEADERS]);
    const lines = values('Sản phẩm');
    const types = values('Loại sản phẩm');
    expect(types[0]).toEqual([
      'Mã sản phẩm',
      'Loại sản phẩm',
      'Tên sản phẩm',
      'Mã sản phẩm gốc',
    ]);
    // Every line names the sample policy, and its code is in the catalogue with the same type and name
    expect(lines.slice(1).map((line) => line[0])).toEqual(
      Array(4).fill(clients[6][1]),
    );
    const catalogue = new Map(
      types.slice(1).map((type) => [type[0], `${type[1]}|${type[2]}`]),
    );
    expect(
      lines
        .slice(1)
        .every((line) => catalogue.get(line[4]) === `${line[3]}|${line[5]}`),
    ).toBe(true);
  });
});
