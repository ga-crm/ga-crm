import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { confirmImport } from '../../../../../test/support/imports.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const LEAD_SHEET = 'Chia Lead';
const LEAD_HEADERS = ['SỐ ĐIỆN THOẠI', 'TÊN KHÁCH HÀNG', 'NGUỒN'];
const CLIENT_HEADERS = ['Mã Khách Hàng', 'Bên Mua BH', 'Nhóm Khách Hàng'];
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
type Agent = ReturnType<typeof request.agent>;
type Cell = string | number | null;

const policy = (policyNo: string, client: string): Cell[] => [
  policyNo,
  client,
  client,
  FC,
  'Khách Hợp Đồng',
  'Khách Hợp Đồng',
  'Đang hiệu lực',
  '01/06/2024',
  '01/06/2044',
  '',
  'Năm',
  '01/06/2099',
  '12000000',
];

/**
 * Decided 11/12/2026 (owner): a written lead or client file that was wrong is taken out by the GA
 * director or Admin. What it created goes for good; what it only updated, and every other import,
 * stays; the uploader reads the note and sends the file again.
 */
describe('Deleting what an import wrote (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let admin: Agent;
  let fc: Agent;
  let head2: Agent;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  /** A staff file, sent and approved by the director. */
  const written = async (
    body: Record<string, unknown>,
    sheets: { name: string; headers: string[]; rows: Cell[][] }[],
  ) => {
    const { id } = (
      await fc
        .post(`${API}/imports`)
        .send({
          snapshotDate: '2026-12-10',
          ...body,
          sheets: sheets.map(({ name, headers }) => ({ name, headers })),
        })
        .expect(201)
    ).body as { id: string };
    for (const sheet of sheets)
      await fc
        .post(`${API}/imports/${id}/rows`)
        .send({
          sheet: sheet.name,
          rows: sheet.rows.map((c, index) => ({ r: index + 2, c })),
        })
        .expect(200);
    await fc.post(`${API}/imports/${id}/validate`).expect(200);
    const done = (await confirmImport(fc, id, head)).body as {
      status: string;
    };
    expect(done.status).toBe('COMMITTED');
    return id;
  };
  const leadFile = (phones: string[]) =>
    written({ fileName: 'lead-sai.xlsx', kind: 'LEADS' }, [
      {
        name: LEAD_SHEET,
        headers: LEAD_HEADERS,
        rows: phones.map((phone) => [phone, 'Khách Nhập Sai', 'Facebook']),
      },
    ]);
  const phonesIn = async (list: string[]) =>
    (
      (
        await ownerDb().query(
          `SELECT phone FROM leads WHERE phone = ANY($1) ORDER BY phone`,
          [list],
        )
      ).rows as { phone: string }[]
    ).map((row) => row.phone);

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, admin, fc, head2] = await Promise.all([
      as('head'),
      as('admin'),
      as('fc'),
      as('head', 2),
    ]);
    const { grants } = (await head.get(`${API}/permissions`).expect(200))
      .body as { grants: Record<string, string[]> };
    await head
      .put(`${API}/permissions`)
      .send({ grants: { ...grants, FC: [...grants.FC, 'leads.import'] } })
      .expect(204);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('decided 11/12/2026: deleting a lead file removes the leads it created and their notes, and nothing else', async () => {
    // A lead the CRM had before; the file names it but only the new ones are its own
    const before = '0978300001';
    await head
      .post(`${API}/leads`)
      .send({
        fullName: 'Khách Có Trước',
        phone: before,
        source: 'Facebook',
        assignedAgentCode: FC,
      })
      .expect(201);
    const wrong = ['0978300002', '0978300003'];
    const id = await leadFile([...wrong, before]);
    const [lead] = (
      await ownerDb().query(`SELECT id FROM leads WHERE phone = $1`, [wrong[0]])
    ).rows as { id: string }[];
    await fc
      .post(`${API}/leads/${lead.id}/notes`)
      .send({ body: 'Đã gọi, hẹn tuần sau' })
      .expect(201);
    // Another day's file is not touched
    const later = '0978300004';
    await leadFile([later]);

    // Only the GA director and Admin delete, and only in their own GA (TEN-7)
    await fc
      .post(`${API}/imports/${id}/revert`)
      .send({ note: 'x' })
      .expect(403);
    await head2
      .post(`${API}/imports/${id}/revert`)
      .send({ note: 'x' })
      .expect(404);
    await head
      .post(`${API}/imports/${id}/revert`)
      .send({ note: '' })
      .expect(400);
    expect(
      (await head.get(`${API}/imports/${id}`).expect(200)).body.canRevert,
    ).toBe(true);

    const note = 'Cột Nguồn sai, sửa theo file mẫu rồi nhập lại.';
    const reverted = (
      await head.post(`${API}/imports/${id}/revert`).send({ note }).expect(200)
    ).body;
    expect(reverted).toMatchObject({
      status: 'REVERTED',
      revertNote: note,
      reverterName: 'Giám đốc GA 1',
      canRevert: false,
    });
    expect(await phonesIn([...wrong, before, later])).toEqual([before, later]);
    expect(
      (
        await ownerDb().query(
          `SELECT count(*)::int AS n FROM interactions WHERE lead_id = $1`,
          [lead.id],
        )
      ).rows[0].n,
    ).toBe(0);
    const [audit] = (
      await ownerDb().query(
        `SELECT action, meta FROM audit_events
          WHERE entity = 'import' AND entity_id = $1 AND action = 'DELETE'`,
        [id],
      )
    ).rows as { meta: Record<string, unknown> }[];
    expect(audit.meta).toMatchObject({ review: 'REVERTED', leads: 2, note });
    await drainOutbox(app);
    const told = (await fc.get(`${API}/notifications`).expect(200)).body
      .items as { type: string; data: { kind?: string } }[];
    expect(told).toContainEqual(
      expect.objectContaining({
        type: 'IMPORT_REVIEW',
        data: expect.objectContaining({ kind: 'REVERTED' }),
      }),
    );
    // The uploader reads the note, and the file goes in again with the same phones
    expect(
      (await fc.get(`${API}/imports/${id}`).expect(200)).body.revertNote,
    ).toBe(note);
    await admin.post(`${API}/imports/${id}/revert`).send({ note }).expect(409);
    await leadFile(wrong);
    expect(await phonesIn(wrong)).toEqual(wrong);
  });

  it('decided 11/12/2026: deleting a client file removes the clients and policies it created; an earlier file’s client stays', async () => {
    const clientFile = (rows: Cell[][], policies: Cell[][]) =>
      written(
        { fileName: 'khach-hang.xlsx', kind: 'SUCCESS', scope: 'CLIENTS' },
        [
          { name: '02_Clients', headers: CLIENT_HEADERS, rows },
          { name: '03_Policies', headers: POLICY_HEADERS, rows: policies },
        ],
      );
    await clientFile(
      [['2000000001', 'Khách Lần Một', 'Bạc']],
      [policy('200000001', '2000000001')],
    );
    const wrong = await clientFile(
      [
        ['2000000001', 'Khách Lần Một', 'Vàng'],
        ['2000000002', 'Khách Lần Hai', 'Bạc'],
      ],
      [policy('200000002', '2000000002')],
    );
    const codes = async () =>
      (
        (
          await ownerDb().query(
            `SELECT success_code FROM clients WHERE success_code LIKE '200000000%' ORDER BY 1`,
          )
        ).rows as { success_code: string }[]
      ).map((row) => row.success_code);
    const policies = async () =>
      (
        (
          await ownerDb().query(
            `SELECT policy_no FROM policies WHERE policy_no LIKE '20000000%' ORDER BY 1`,
          )
        ).rows as { policy_no: string }[]
      ).map((row) => row.policy_no);
    expect(await codes()).toEqual(['2000000001', '2000000002']);

    await admin
      .post(`${API}/imports/${wrong}/revert`)
      .send({ note: 'Sai nhóm khách hàng' })
      .expect(200);
    expect(await codes()).toEqual(['2000000001']);
    expect(await policies()).toEqual(['200000001']);
    // The client the earlier file created is still the FC's
    const list = (await fc.get(`${API}/clients`).expect(200)).body.items as {
      successCode: string;
    }[];
    expect(list.map((item) => item.successCode)).toContain('2000000001');

    await clientFile(
      [['2000000002', 'Khách Lần Hai', 'Bạc']],
      [policy('200000002', '2000000002')],
    );
    expect(await codes()).toEqual(['2000000001', '2000000002']);
  });

  it('decided 11/12/2026: a file not written cannot be deleted', async () => {
    const { id } = (
      await fc
        .post(`${API}/imports`)
        .send({
          fileName: 'chua-ghi.xlsx',
          snapshotDate: '2026-12-10',
          kind: 'LEADS',
          sheets: [{ name: LEAD_SHEET, headers: LEAD_HEADERS }],
        })
        .expect(201)
    ).body as { id: string };
    await fc
      .post(`${API}/imports/${id}/rows`)
      .send({
        sheet: LEAD_SHEET,
        rows: [{ r: 2, c: ['0978300009', 'Khách Chưa Ghi', 'Facebook'] }],
      })
      .expect(200);
    await fc.post(`${API}/imports/${id}/validate`).expect(200);
    await fc.post(`${API}/imports/${id}/submit`).expect(200);
    expect(
      (
        await head
          .post(`${API}/imports/${id}/revert`)
          .send({ note: 'x' })
          .expect(409)
      ).body.error,
    ).toBe('import_not_committed');
  });

  it('decided 11/12/2026: before deleting, the reviewer sees what the file created; deleting the leads chosen keeps the rest written', async () => {
    const phones = ['0977300001', '0977300002', '0977300003'];
    const id = await leadFile(phones);
    type Created = {
      kind: string;
      total: number;
      summary: { records: number; notes: number };
      items: { id: string; name: string; code: string }[];
    };
    await fc.get(`${API}/imports/${id}/created`).expect(403);
    await head2.get(`${API}/imports/${id}/created`).expect(404);
    const seen = (await head.get(`${API}/imports/${id}/created`).expect(200))
      .body as Created;
    expect(seen).toMatchObject({ kind: 'LEADS', total: 3 });
    expect(seen.summary.records).toBe(3);
    expect(seen.items.map((item) => item.code).sort()).toEqual(phones);
    // CLAUDE.md rule 3: Admin reviews with the phones masked
    const masked = (await admin.get(`${API}/imports/${id}/created`).expect(200))
      .body as Created;
    expect(masked.items.some((item) => phones.includes(item.code))).toBe(false);

    const first = seen.items.find((item) => item.code === phones[0])!;
    const done = (
      await head
        .post(`${API}/imports/${id}/revert`)
        .send({ note: 'Số này nhập nhầm', ids: [first.id] })
        .expect(200)
    ).body as { status: string; revertNote: string };
    expect(done).toMatchObject({
      status: 'COMMITTED',
      revertNote: 'Số này nhập nhầm',
    });
    expect(await phonesIn(phones)).toEqual(phones.slice(1));
    const audit = (
      await ownerDb().query(
        `SELECT meta FROM audit_events WHERE entity = 'import' AND entity_id = $1 AND action = 'DELETE'`,
        [id],
      )
    ).rows as { meta: Record<string, unknown> }[];
    expect(audit.map((row) => row.meta)).toEqual([
      expect.objectContaining({ review: 'REVERTED_PART', leads: 1 }),
    ]);
    await drainOutbox(app);
    const told = (
      (await fc.get(`${API}/notifications`).expect(200)).body.items as {
        type: string;
        data: { kind?: string };
      }[]
    ).filter((item) => item.type === 'IMPORT_REVIEW');
    expect(told.map((item) => item.data.kind)).toContain('REVERTED_PART');

    // A lead the file did not create is not deleted through it
    const other = await leadFile(['0977300009']);
    const outside = (
      (await head.get(`${API}/imports/${other}/created`).expect(200))
        .body as Created
    ).items[0];
    await head
      .post(`${API}/imports/${id}/revert`)
      .send({ note: 'Thử xóa lead của file khác', ids: [outside.id] })
      .expect(200);
    expect(await phonesIn(['0977300009'])).toEqual(['0977300009']);
    // The rest of the file still goes as a whole afterwards
    await head
      .post(`${API}/imports/${id}/revert`)
      .send({ note: 'Xóa hết' })
      .expect(200);
    expect(await phonesIn(phones)).toEqual([]);
  });

  it('decided 11/12/2026: deleting one client of a client file takes its policy and keeps the other client', async () => {
    const id = await written(
      { fileName: 'khach-mot-phan.xlsx', kind: 'SUCCESS', scope: 'CLIENTS' },
      [
        {
          name: '02_Clients',
          headers: CLIENT_HEADERS,
          rows: [
            ['2100000001', 'Khách Bỏ Một', 'Bạc'],
            ['2100000002', 'Khách Giữ Lại', 'Bạc'],
          ],
        },
        {
          name: '03_Policies',
          headers: POLICY_HEADERS,
          rows: [
            policy('210000001', '2100000001'),
            policy('210000002', '2100000002'),
          ],
        },
      ],
    );
    const seen = (await head.get(`${API}/imports/${id}/created`).expect(200))
      .body as {
      kind: string;
      summary: { records: number; policies: number };
      items: { id: string; code: string; policies: number }[];
    };
    expect(seen).toMatchObject({
      kind: 'CLIENTS',
      summary: { records: 2, policies: 2 },
    });
    const gone = seen.items.find((item) => item.code === '2100000001')!;
    expect(gone.policies).toBe(1);
    await admin
      .post(`${API}/imports/${id}/revert`)
      .send({ note: 'Khách này không phải của FC', ids: [gone.id] })
      .expect(200);
    const left = (
      await ownerDb().query(
        `SELECT c.success_code, p.policy_no FROM clients c
           LEFT JOIN policies p ON p.holder_client_id = c.id
          WHERE c.success_code LIKE '21000000%' ORDER BY 1`,
      )
    ).rows as { success_code: string; policy_no: string | null }[];
    expect(left).toEqual([
      { success_code: '2100000002', policy_no: '210000002' },
    ]);
  });

  it('decided 11/12/2026: the GA director or Admin deletes a client with its policies after seeing what goes; a linked lead stays', async () => {
    await written(
      { fileName: 'khach-se-xoa.xlsx', kind: 'SUCCESS', scope: 'CLIENTS' },
      [
        {
          name: '02_Clients',
          headers: CLIENT_HEADERS,
          rows: [['2200000001', 'Khách Sẽ Xóa', 'Bạc']],
        },
        {
          name: '03_Policies',
          headers: POLICY_HEADERS,
          rows: [policy('220000001', '2200000001')],
        },
      ],
    );
    const [client] = (
      await ownerDb().query(
        `SELECT id, tenant_id FROM clients WHERE success_code = '2200000001'`,
      )
    ).rows as { id: string; tenant_id: string }[];
    // A lead linked to the client (LEAD-32)
    await leadFile(['0977300020']);
    await ownerDb().query(
      `UPDATE leads SET client_id = $1, link_status = 'CONFIRMED' WHERE phone = '0977300020'`,
      [client.id],
    );

    await fc.get(`${API}/clients/${client.id}/removal`).expect(403);
    await fc.delete(`${API}/clients/${client.id}`).expect(403);
    await head2.get(`${API}/clients/${client.id}/removal`).expect(404);
    await head2.delete(`${API}/clients/${client.id}`).expect(404);
    expect(
      (await head.get(`${API}/clients/${client.id}/removal`).expect(200)).body,
    ).toEqual({ policies: 1, applications: 0, notes: 0, tasks: 0, leads: 1 });

    await admin.delete(`${API}/clients/${client.id}`).expect(204);
    await head.get(`${API}/clients/${client.id}`).expect(404);
    expect(
      (
        await ownerDb().query(
          `SELECT count(*)::int AS n FROM policies WHERE policy_no = '220000001'`,
        )
      ).rows[0].n,
    ).toBe(0);
    const [lead] = (
      await ownerDb().query(
        `SELECT client_id, link_status FROM leads WHERE phone = '0977300020'`,
      )
    ).rows as { client_id: string | null; link_status: string }[];
    expect(lead).toEqual({ client_id: null, link_status: 'NONE' });
    const audit = (
      await ownerDb().query(
        `SELECT action, meta FROM audit_events WHERE entity = 'client' AND entity_id = $1`,
        [client.id],
      )
    ).rows as { action: string; meta: Record<string, unknown> }[];
    expect(audit).toContainEqual({
      action: 'DELETE',
      meta: { policies: 1, applications: 0 },
    });
  });
});
