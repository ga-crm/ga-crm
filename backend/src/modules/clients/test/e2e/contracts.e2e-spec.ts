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

  it('CUS-8: a row per policy owner the viewer sees, with their policies; only the agent of the owner sees the contact (PDP-3)', async () => {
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
    const byDirector = (await list(head, { q: POLICY })).items;
    // Decided 06/12/2026: the care note is private like the phone
    expect(byDirector[0].holder).toMatchObject({
      phone: MASKED,
      email: MASKED,
      careInfo: MASKED,
    });
    // A line manager does not see the policies of their line; another GA sees nothing (TEN-7)
    expect((await list(um, { q: POLICY })).total).toBe(0);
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

  it('downloads as the insurer writes the file, audited (PDP-8); masked contact for the director', async () => {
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
    // Decided 07/12/2026: the 24 columns; email and the care note stay on the client page
    expect(row).toMatchObject({
      STT: '1',
      'Số HĐBH': POLICY,
      'Bên mua BH': 'Khách Danh Sách Hợp Đồng',
      SĐT: MASKED,
      // Blank fields stay blank
      'Tỉnh/ Thành Phố': '',
      Tuổi: '',
    });
    expect(row['Mã khách hàng']).toMatch(/^\d{10}$/);
    expect((res.body as Buffer).includes(Buffer.from(PHONE))).toBe(false);
    expect((res.body as Buffer).includes(Buffer.from('Gọi buổi tối'))).toBe(
      false,
    );
    const { rows: audits } = await ownerDb().query<{ meta: { file: string } }>(
      `SELECT meta FROM audit_events WHERE action = 'EXPORT' AND entity = 'policy' ORDER BY at DESC LIMIT 1`,
    );
    expect(audits[0]?.meta.file).toBe('contracts');
  });

  it('needs exports.data to download; the template is for whoever imports', async () => {
    await um.get(`${API}/clients/contracts/export.xlsx`).expect(403);
    await fc.get(`${API}/clients/contracts/export.xlsx`).expect(403);
    // Decided 04/12/2026: Admin holds exports.data as the director does; contact data stays masked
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
    ).toMatchObject({ 'Số HĐBH': POLICY, SĐT: MASKED });
    expect((byAdmin.body as Buffer).includes(Buffer.from(PHONE))).toBe(false);
    const res = await fc
      .get(`${API}/clients/contracts/template.xlsx`)
      .buffer(true)
      .parse(binary)
      .expect(200);
    const rows = await sheetOf(res.body as Buffer);
    expect(rows[5]).toEqual([...CONTRACT_FILE_HEADERS]);
    expect(rows[6][1]).toBe('000000123');
  });
});
