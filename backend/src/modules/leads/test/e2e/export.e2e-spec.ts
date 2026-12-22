import type { INestApplication } from '@nestjs/common';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { LEAD_FILE_HEADERS } from '../../export/lead-file.constants.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const HEAD = '00100001';
const FC = '00100004';
const OWN_PHONE = '0912000881';
const FC_PHONE = '0912000882';
const MASKED = '**********';
type Agent = ReturnType<typeof request.agent>;

/** Reads a downloaded workbook back: its first sheet, row by row, as text. */
async function sheetOf(body: Buffer): Promise<string[][]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(body as unknown as ArrayBuffer);
  const rows: string[][] = [];
  workbook.worksheets[0].eachRow((row) => {
    rows.push(
      LEAD_FILE_HEADERS.map((_, index) => {
        // Every cell of the lead file is text
        return row.getCell(index + 1).text;
      }),
    );
  });
  return rows;
}

const binary = (res: request.Response, done: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

/** Decided 03/12/2026: the lead list downloads as the customer's 11-column lead file. */
describe('Lead file download (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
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

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, admin, head2] = await Promise.all([
      as('head'),
      as('admin'),
      as('head', 2),
    ]);
    for (const [fullName, phone, agent] of [
      ['Khách Của Giám Đốc', OWN_PHONE, HEAD],
      ['Khách Của FC Tải Về', FC_PHONE, FC],
    ] as const)
      await admin
        .post(`${API}/leads`)
        .send({ fullName, phone, source: 'Facebook', assignedAgentCode: agent })
        .expect(201);
    const lead = (
      await head.get(`${API}/leads`).query({ q: 'Khách Của Giám Đốc' }).expect(200)
    ).body.items[0] as { id: string };
    await head
      .post(`${API}/lead-options`)
      .send({ kind: 'phone_source', label: 'Xin số' })
      .expect(201);
    await head
      .patch(`${API}/leads/${lead.id}`)
      .send({ phoneSource: 'Xin số', description: '11/05 đang tư vấn' })
      .expect(200);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('writes the 11 headers of the template, in its order, then one row per lead of the filter', async () => {
    const res = await head
      .get(`${API}/leads/export.xlsx`)
      .query({ source: 'Facebook' })
      .buffer(true)
      .parse(binary)
      .expect(200)
      .expect('Content-Type', /spreadsheetml/);
    const rows = await sheetOf(res.body as Buffer);
    expect(rows[0]).toEqual([...LEAD_FILE_HEADERS]);
    const own = rows.find((row) => row[2] === 'Khách Của Giám Đốc');
    expect(own).toMatchObject({
      0: 'Giám đốc GA 1',
      1: expect.stringMatching(/^\d{2}\/\d{2}\/\d{4}$/),
      3: OWN_PHONE,
      4: 'Xin số',
      6: 'Facebook',
      10: '11/05 đang tư vấn',
    });
  });

  it("PDP-3 (changed 09/12/2026): the director's file keeps every lead's phone, Admin's only their own; the export is audited (PDP-8)", async () => {
    const res = await head
      .get(`${API}/leads/export.xlsx`)
      .query({ source: 'Facebook' })
      .buffer(true)
      .parse(binary)
      .expect(200);
    const fcRow = (await sheetOf(res.body as Buffer)).find(
      (row) => row[2] === 'Khách Của FC Tải Về',
    );
    expect(fcRow?.[3]).toBe(FC_PHONE);
    // Admin, who looks after neither lead, gets the FC's phone masked
    const byAdmin = await admin
      .get(`${API}/leads/export.xlsx`)
      .query({ source: 'Facebook' })
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(
      (await sheetOf(byAdmin.body as Buffer)).find(
        (row) => row[2] === 'Khách Của FC Tải Về',
      )?.[3],
    ).toBe(MASKED);
    expect((byAdmin.body as Buffer).includes(Buffer.from(FC_PHONE))).toBe(
      false,
    );
    const { rows } = await ownerDb().query<{ meta: { file: string } }>(
      `SELECT meta FROM audit_events WHERE action = 'EXPORT' AND entity = 'lead' ORDER BY at DESC LIMIT 1`,
    );
    expect(rows[0]?.meta.file).toBe('leads');
  });

  it('needs exports.data, and GA-2 never gets the leads of GA-1', async () => {
    for (const key of ['bm', 'um', 'fc'])
      await (await as(key)).get(`${API}/leads/export.xlsx`).expect(403);
    // Decided 04/12/2026: Admin holds exports.data as the director does; phones stay masked (PDP-3)
    const byAdmin = await admin
      .get(`${API}/leads/export.xlsx`)
      .query({ source: 'Facebook' })
      .buffer(true)
      .parse(binary)
      .expect(200);
    const adminRows = await sheetOf(byAdmin.body as Buffer);
    expect(
      adminRows.find((row) => row[2] === 'Khách Của FC Tải Về')?.[3],
    ).toBe(MASKED);
    for (const phone of [FC_PHONE, OWN_PHONE])
      expect((byAdmin.body as Buffer).includes(Buffer.from(phone))).toBe(false);
    const res = await head2
      .get(`${API}/leads/export.xlsx`)
      .buffer(true)
      .parse(binary)
      .expect(200);
    const rows = await sheetOf(res.body as Buffer);
    expect(rows.some((row) => row[2].startsWith('Khách Của'))).toBe(false);
  });
});
