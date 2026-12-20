import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { logContact } from '../../../../../test/support/contact.js';
import { confirmImport } from '../../../../../test/support/imports.js';
import {
  demoEmail,
  seedDemoData,
  withoutAgentCode,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const HEADERS = [
  'SỐ ĐIỆN THOẠI',
  'TÊN KHÁCH HÀNG',
  'NGÀY CẬP NHẬT LEAD',
  'Mã đại lý',
  'TỈNH/TP',
  'SẢN PHẨM',
  'TIẾN ĐỘ TƯ VẤN TVV',
];
/** Later than every lead below once it is moved back in time, so the file wins (IMP-26). */
const ROW_DATE = '02/11/2026';
// LEAD-33 compares Success dates with the lead's day, which is today
const TODAY = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const TODAY_VN = TODAY.split('-').reverse().join('/');
type Agent = ReturnType<typeof request.agent>;
type Cell = string | number | null;

/** Section 12.4: what a GA's lead file and a Success file do to leads already in the CRM. */
describe('Lead file on existing leads (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let admin: Agent;
  let fc: Agent;
  let phones = 0;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const nextPhone = () => {
    phones += 1;
    return `09661000${String(phones).padStart(2, '0')}`;
  };
  /** A lead Admin gives the FC, so it is not the FC's own (LEAD-9). */
  const given = async (body: Record<string, unknown> = {}) => {
    const phone = nextPhone();
    const id = (
      await admin
        .post(`${API}/leads`)
        .send({
          fullName: 'Khách Có Sẵn',
          phone,
          source: 'Facebook',
          assignedAgentCode: FC,
          ...body,
        })
        .expect(201)
    ).body.id as string;
    return { id, phone };
  };
  /** The lead was last touched long before the file's rows. */
  const backdate = (id: string) =>
    ownerDb().query(
      `UPDATE leads SET updated_at = '2026-01-01T00:00:00Z' WHERE id = $1`,
      [id],
    );
  const stored = async (id: string) =>
    (await ownerDb().query(`SELECT * FROM leads WHERE id = $1`, [id]))
      .rows[0] as Record<string, unknown>;
  const fileRow = (
    phone: string,
    patch: {
      agent?: string;
      province?: string;
      product?: string;
      note?: string;
    } = {},
  ): Cell[] => [
    phone,
    'Khách Có Sẵn',
    ROW_DATE,
    patch.agent ?? null,
    patch.province ?? null,
    patch.product ?? null,
    patch.note ?? null,
  ];
  const importLeads = async (
    rows: Cell[][],
    by: Agent = admin,
    headers: string[] = HEADERS,
  ) => {
    const { id } = (
      await by
        .post(`${API}/imports`)
        .send({
          fileName: 'chia-lead.xlsx',
          snapshotDate: '2026-11-06',
          kind: 'LEADS',
          sheets: [{ name: 'Chia Lead', headers }],
        })
        .expect(201)
    ).body;
    await by
      .post(`${API}/imports/${id}/rows`)
      .send({
        sheet: 'Chia Lead',
        rows: rows.map((c, index) => ({ r: index + 2, c })),
      })
      .expect(200);
    await by.post(`${API}/imports/${id}/validate`).expect(200);
    const done = (await confirmImport(by, id, head)).body;
    expect(done.status).toBe('COMMITTED');
    return id as string;
  };
  const importSuccess = (sheet: string, headers: string[], rows: Cell[][]) =>
    // Decided 06/12/2026: a GA file that manages the FCs' policies comes from someone without an
    // agent code; a director with one imports only their own data
    withoutAgentCode(demoEmail(1, 'head'), async () => {
      const { id } = (
        await head
          .post(`${API}/imports`)
          .send({
            fileName: 'success.xlsx',
            snapshotDate: TODAY,
            kind: 'SUCCESS',
            // Decided 30/11/2026: each Success import names its screen's data
            scope: 'CLIENTS',
            sheets: [{ name: sheet, headers }],
          })
          .expect(201)
      ).body;
      await head
        .post(`${API}/imports/${id}/rows`)
        .send({ sheet, rows: rows.map((c, index) => ({ r: index + 2, c })) })
        .expect(200);
      await head.post(`${API}/imports/${id}/validate`).expect(200);
      await confirmImport(head, id, head);
      return id as string;
    });

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, admin, fc] = await Promise.all([as('head'), as('admin'), as('fc')]);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('decided 27/11/2026: a file assigning a lead of the pool takes it out, as a manual assignment does', async () => {
    const { id, phone } = await given();
    const saved = await fc
      .patch(`${API}/leads/${id}`)
      .send({ careStatus: 'DROPPED' })
      .expect(200);
    expect(saved.body.released).toBe(true);
    expect(await stored(id)).toMatchObject({
      released_from: FC,
      release_reason: 'DROPPED',
    });
    await backdate(id);

    await importLeads([fileRow(phone, { agent: FC })]);
    const lead = await stored(id);
    expect(lead).toMatchObject({
      assigned_agent_code: FC,
      released_at: null,
      released_from: null,
      release_reason: null,
      // Decided 20/12/2026 (owner): given out again, it starts its care over and keeps the mark
      care_status: null,
      stage: 'CONTACTED',
    });
    expect(lead.dropped_at).not.toBeNull();
    // The file's hand-over and the care started over read as one step of "Lịch sử phân công"
    const steps = (
      await ownerDb().query(
        `SELECT field, changed_at, import_id FROM lead_history
          WHERE lead_id = $1 AND field IN ('assignee', 'careStatus') AND import_id IS NOT NULL`,
        [id],
      )
    ).rows as { field: string; changed_at: Date; import_id: string }[];
    expect(steps.map((step) => step.field).toSorted()).toEqual([
      'assignee',
      'careStatus',
    ]);
    expect(
      new Set(steps.map((step) => step.changed_at.toISOString())).size,
    ).toBe(1);
    const pool = (
      await head.get(`${API}/leads`).query({ released: 1 }).expect(200)
    ).body.items as { id: string }[];
    expect(pool.map((item) => item.id)).not.toContain(id);
  });

  it('decided 20/12/2026: a row saying "Chốt xịt" sends its lead to the pool, even with an agent named', async () => {
    const headers = [...HEADERS, 'Trạng Thái Hiện Tại'];
    const held = await given();
    await backdate(held.id);
    const fresh = nextPhone();
    await importLeads(
      [
        [...fileRow(held.phone, { agent: FC }), 'Chốt xịt'],
        [...fileRow(fresh, { agent: FC }), 'Chốt xịt'],
      ],
      admin,
      headers,
    );
    const created = (
      await ownerDb().query(`SELECT id FROM leads WHERE phone = $1`, [fresh])
    ).rows[0] as { id: string };
    for (const id of [held.id, created.id]) {
      const lead = await stored(id);
      expect(lead).toMatchObject({
        assigned_agent_code: null,
        care_status: 'DROPPED',
        release_reason: 'DROPPED',
        released_from: FC,
      });
      expect(lead.dropped_at).not.toBeNull();
    }
    await fc.get(`${API}/leads/${held.id}`).expect(404);
  });

  it("decided 10/12/2026: the leads an agent uploads are that agent's, whatever the agent column says", async () => {
    const { grants } = (await head.get(`${API}/permissions`).expect(200))
      .body as { grants: Record<string, string[]> };
    await head
      .put(`${API}/permissions`)
      .send({ grants: { ...grants, FC: [...grants.FC, 'leads.import'] } })
      .expect(204);
    try {
      const phone = nextPhone();
      await importLeads(
        [fileRow(phone, { agent: 'Người Khác' })],
        await as('fc'),
      );
      const created = (
        await ownerDb().query(
          `SELECT assigned_agent_code FROM leads WHERE phone = $1`,
          [phone],
        )
      ).rows[0] as { assigned_agent_code: string | null };
      expect(created.assigned_agent_code).toBe(FC);
      // A lead manager still assigns through the column (IMP-24)
      const other = nextPhone();
      await importLeads([fileRow(other, { agent: 'Người Khác' })]);
      const pooled = (
        await ownerDb().query(
          `SELECT assigned_agent_code FROM leads WHERE phone = $1`,
          [other],
        )
      ).rows[0] as { assigned_agent_code: string | null };
      expect(pooled.assigned_agent_code).toBeNull();
      // The agent uploads the same day's file again: the unassigned lead becomes theirs, and its
      // data stays as the CRM has it, since the row is not newer (IMP-26)
      await importLeads(
        [fileRow(other, { province: 'TP HCM' })],
        await as('fc'),
      );
      const claimed = (
        await ownerDb().query(
          `SELECT assigned_agent_code, province FROM leads WHERE phone = $1`,
          [other],
        )
      ).rows[0] as {
        assigned_agent_code: string | null;
        province: string | null;
      };
      expect(claimed).toEqual({ assigned_agent_code: FC, province: null });
    } finally {
      await head.put(`${API}/permissions`).send({ grants }).expect(204);
    }
  });

  it("decided 13/12/2026: an agent's file never writes over another agent's lead, nor finds it", async () => {
    const { grants } = (await head.get(`${API}/permissions`).expect(200))
      .body as { grants: Record<string, string[]> };
    await head
      .put(`${API}/permissions`)
      .send({ grants: { ...grants, UM: [...grants.UM, 'leads.import'] } })
      .expect(204);
    try {
      // The FC's lead, older than the file, so the row would otherwise win (IMP-26)
      const theirs = await given();
      await backdate(theirs.id);
      const fresh = nextPhone();
      const um = await as('um');
      const importId = await importLeads(
        [fileRow(theirs.phone, { province: 'TP HCM' }), fileRow(fresh)],
        um,
      );

      // The FC's lead is untouched and stays theirs
      expect(await stored(theirs.id)).toMatchObject({
        assigned_agent_code: FC,
        province: null,
      });
      // The row is refused; the uploader's own new lead goes in
      const { body } = await head
        .get(`${API}/imports/${importId}/errors`)
        .expect(200);
      expect(
        (body.items as { row: number; code: string }[]).map((item) => [
          item.row,
          item.code,
        ]),
      ).toEqual([[2, 'lead_of_other_agent']]);
      expect(
        (
          (
            await ownerDb().query(
              `SELECT assigned_agent_code FROM leads WHERE phone = $1`,
              [fresh],
            )
          ).rows[0] as { assigned_agent_code: string }
        ).assigned_agent_code,
      ).toBe('00100003');
      // LEAD-6 (changed 15/12/2026): the UM opens the FC's lead as their line manager, but their
      // file still does not write over it (decided 13/12/2026)
      await um.get(`${API}/leads/${theirs.id}`).expect(200);
    } finally {
      await head.put(`${API}/permissions`).send({ grants }).expect(204);
    }
  });

  it('decided 26/11/2026: another province drops the commune, an unknown one unlinks both, the same one keeps them', async () => {
    const place = { provinceCode: '01', wardCode: '00004' };
    const moved = await given({ ...place, productCode: 'AN_TAM_SONG_HANH' });
    const unknown = await given(place);
    const same = await given(place);
    for (const lead of [moved, unknown, same]) await backdate(lead.id);

    const importId = await importLeads([
      fileRow(moved.phone, {
        province: 'TP HCM',
        product: 'Sản phẩm không có trong danh mục',
        note: 'Ghi chú từ file',
      }),
      // Merged away in 2025, so it names no current province
      fileRow(unknown.phone, { province: 'Bình Dương' }),
      fileRow(same.phone, { province: 'Hà Nội' }),
    ]);

    expect(await stored(moved.id)).toMatchObject({
      province: 'TP HCM',
      province_code: '79',
      ward_code: null,
      // TENANT-5: a changed product text naming no product unlinks the product
      product_interest: 'Sản phẩm không có trong danh mục',
      product_code: null,
    });
    const { rows: ward } = await ownerDb().query(
      `SELECT old_value, new_value, import_id FROM lead_history WHERE lead_id = $1 AND field = 'ward'`,
      [moved.id],
    );
    expect(ward).toEqual([
      { old_value: 'Ba Đình', new_value: null, import_id: importId },
    ]);
    expect(await stored(unknown.id)).toMatchObject({
      province: 'Bình Dương',
      province_code: null,
      ward_code: null,
    });
    expect(await stored(same.id)).toMatchObject({
      province_code: '01',
      ward_code: '00004',
    });
  });

  it('NOTE-7: a file note on a lead the file does not move belongs to its agent', async () => {
    const { id, phone } = await given();
    await backdate(id);
    await importLeads([fileRow(phone, { note: 'Khách hẹn tuần sau' })]);
    const { rows } = await ownerDb().query(
      `SELECT agent_code FROM interactions WHERE lead_id = $1 AND source = 'IMPORT'`,
      [id],
    );
    expect(rows).toEqual([{ agent_code: FC }]);
  });

  it('LEAD-33: a Success import moves only leads still in the CRM, and audits each move', async () => {
    const pairs = [
      { policyNo: '800000031', code: '8000000031', applicationNo: 'A8031' },
      { policyNo: '800000032', code: '8000000032', applicationNo: 'A8032' },
    ];
    const leads: string[] = [];
    for (const [index, pair] of pairs.entries()) {
      const name = `Khách Liên Kết ${index + 1}`;
      const clientId = (
        await fc
          .post(`${API}/clients`)
          .send({
            successCode: pair.code,
            policyNo: pair.policyNo,
            role: 'PO',
            name,
          })
          .expect(201)
      ).body.id as string;
      const { id } = await given({ fullName: name, consent: true });
      await logContact(id);
      await fc
        .patch(`${API}/leads/${id}`)
        .send({ stage: 'PROPOSAL' })
        .expect(200);
      await fc.post(`${API}/leads/${id}/link`).send({ clientId }).expect(204);
      leads.push(id);
    }
    const [kept, removed] = leads;
    // LEAD-40: a soft-deleted lead keeps its link while it waits in the bin
    await head
      .delete(`${API}/leads/${removed}`)
      .send({ reason: 'Tạo nhầm', mode: 'SOFT' })
      .expect(204);

    // MAN-8: the file names the hand-added clients by the codes typed for them (decided 07/12/2026)
    await importSuccess(
      '03_Policies',
      [
        'Số HĐBH',
        'Mã KH BMBH',
        'Mã đại lý',
        'Bên mua BH',
        'NĐBH chính',
        'Tình trạng',
        'Ngày hiệu lực',
        'Ngày đáo hạn',
        'Định kỳ đóng phí',
        'Phí định kỳ/cơ bản định kỳ',
      ],
      pairs.map((pair, index) => [
        pair.policyNo,
        pair.code,
        FC,
        `Khách Liên Kết ${index + 1}`,
        `Khách Liên Kết ${index + 1}`,
        'Đang hiệu lực',
        '01/06/2024',
        '01/06/2044',
        'Năm',
        '12000000',
      ]),
    );
    const importId = await importSuccess(
      '05_Applications',
      [
        'Số HSYCBH',
        'Mã đại lý',
        'Mã KH',
        'Bên mua BH',
        'Ngày tạo hồ sơ',
        'Tình trạng',
        'Số HĐBH',
      ],
      pairs.map((pair, index) => [
        pair.applicationNo,
        FC,
        pair.code,
        `Khách Liên Kết ${index + 1}`,
        TODAY_VN,
        'Đang chờ NB xử lý',
        '',
      ]),
    );

    expect(await stored(kept)).toMatchObject({
      stage: 'SUBMITTED',
      care_status: 'WON',
      application_no: 'A8031',
    });
    expect(await stored(removed)).toMatchObject({
      stage: 'PROPOSAL',
      care_status: null,
      application_no: null,
    });
    const audited = async (id: string) =>
      (
        await ownerDb().query(
          `SELECT meta FROM audit_events
            WHERE entity = 'lead' AND entity_id = $1 AND action = 'UPDATE' AND meta->>'importId' = $2`,
          [id, importId],
        )
      ).rows as { meta: { fields: string[] } }[];
    const [event] = await audited(kept);
    expect(event.meta.fields).toEqual(
      expect.arrayContaining(['stage', 'careStatus', 'applicationNo']),
    );
    expect(await audited(removed)).toEqual([]);
  });

  it('TEN-7: a GA-2 file never touches a GA-1 lead with the same phone', async () => {
    const { id, phone } = await given({
      provinceCode: '01',
      wardCode: '00004',
    });
    await backdate(id);
    const other = await as('admin', 2);
    const { id: importId } = (
      await other
        .post(`${API}/imports`)
        .send({
          fileName: 'chia-lead.xlsx',
          snapshotDate: '2026-11-06',
          kind: 'LEADS',
          sheets: [{ name: 'Chia Lead', headers: HEADERS }],
        })
        .expect(201)
    ).body;
    await other
      .post(`${API}/imports/${importId}/rows`)
      .send({
        sheet: 'Chia Lead',
        rows: [{ r: 2, c: fileRow(phone, { province: 'TP HCM' }) }],
      })
      .expect(200);
    await other.post(`${API}/imports/${importId}/validate`).expect(200);
    await confirmImport(other, importId, head);
    expect(await stored(id)).toMatchObject({
      province_code: '01',
      ward_code: '00004',
    });
  });
});
