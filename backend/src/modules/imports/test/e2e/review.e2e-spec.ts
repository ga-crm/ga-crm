import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const SHEET = 'Chia Lead';
const HEADERS = ['SỐ ĐIỆN THOẠI', 'TÊN KHÁCH HÀNG', 'NGUỒN'];
type Agent = ReturnType<typeof request.agent>;

/**
 * Decided 11/12/2026 (owner): a staff member's lead or client file waits for the GA director or
 * Admin (`imports.review`), who writes it as its uploader or sends it back with a note.
 */
describe('Reviewing staff imports (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let admin: Agent;
  let fc: Agent;
  let head2: Agent;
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
    return `09772000${String(phones).padStart(2, '0')}`;
  };
  /** A checked lead file, not yet written. */
  const checked = async (by: Agent, phonesInFile: string[]) => {
    const { id } = (
      await by
        .post(`${API}/imports`)
        .send({
          fileName: 'lead-cua-toi.xlsx',
          snapshotDate: '2026-12-10',
          kind: 'LEADS',
          sheets: [{ name: SHEET, headers: HEADERS }],
        })
        .expect(201)
    ).body as { id: string };
    await by
      .post(`${API}/imports/${id}/rows`)
      .send({
        sheet: SHEET,
        rows: phonesInFile.map((phone, index) => ({
          r: index + 2,
          c: [phone, 'Khách Chờ Duyệt', 'Facebook'],
        })),
      })
      .expect(200);
    await by.post(`${API}/imports/${id}/validate`).expect(200);
    return id;
  };
  const leadsWith = async (list: string[]) =>
    (
      await ownerDb().query(
        `SELECT phone, assigned_agent_code FROM leads WHERE phone = ANY($1) ORDER BY phone`,
        [list],
      )
    ).rows as { phone: string; assigned_agent_code: string | null }[];
  const told = async (agent: Agent) =>
    (
      (await agent.get(`${API}/notifications`).expect(200)).body.items as {
        type: string;
        data: { kind?: string; fileName?: string };
        link: string;
      }[]
    ).filter((item) => item.type === 'IMPORT_REVIEW');

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, admin, fc, head2] = await Promise.all([
      as('head'),
      as('admin'),
      as('fc'),
      as('head', 2),
    ]);
    // The FC may import leads, as on staging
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

  it('decided 11/12/2026: a FC sends the file; nothing is written until the director approves, then the leads are the FC’s (IMP-26)', async () => {
    const own = [nextPhone(), nextPhone()];
    const id = await checked(fc, own);
    const detail = (await fc.get(`${API}/imports/${id}`).expect(200)).body;
    expect(detail).toMatchObject({ canCommit: false, canSubmit: true });

    // The FC cannot write it, only send it
    expect(
      (await fc.post(`${API}/imports/${id}/commit`).expect(409)).body.error,
    ).toBe('import_review_required');
    const sent = (await fc.post(`${API}/imports/${id}/submit`).expect(200))
      .body;
    expect(sent.status).toBe('PENDING_REVIEW');
    expect(await leadsWith(own)).toEqual([]);

    // The director and Admin are told; a FC cannot decide
    await drainOutbox(app);
    for (const reviewer of [head, admin])
      expect(await told(reviewer)).toContainEqual(
        expect.objectContaining({
          data: expect.objectContaining({
            kind: 'SUBMITTED',
            fileName: 'lead-cua-toi.xlsx',
          }),
          link: `/imports/${id}`,
        }),
      );
    await fc.post(`${API}/imports/${id}/approve`).expect(403);
    const pending = (
      await head
        .get(`${API}/imports`)
        .query({ status: 'PENDING_REVIEW' })
        .expect(200)
    ).body;
    expect(pending.pendingReview).toBeGreaterThanOrEqual(1);
    expect(pending.items.map((item: { id: string }) => item.id)).toContain(id);
    // The history filters by kind and uploader; only who sees every import lists the uploaders
    const fcId = (await fc.get(`${API}/me`).expect(200)).body.user.id;
    const byFc = (
      await head
        .get(`${API}/imports`)
        .query({ kind: 'LEADS', userId: fcId })
        .expect(200)
    ).body.items as { id: string; kind: string }[];
    expect(byFc.map((item) => item.id)).toContain(id);
    expect(byFc.every((item) => item.kind === 'LEADS')).toBe(true);
    expect(
      (
        await head
          .get(`${API}/imports`)
          .query({ kind: 'SUCCESS', userId: fcId })
          .expect(200)
      ).body.items.map((item: { id: string }) => item.id),
    ).not.toContain(id);
    const uploaders = (await head.get(`${API}/imports/uploaders`).expect(200))
      .body.items as { id: string }[];
    expect(uploaders.map((item) => item.id)).toContain(fcId);
    await fc.get(`${API}/imports/uploaders`).expect(403);
    expect(
      (await head.get(`${API}/imports/${id}`).expect(200)).body.canReview,
    ).toBe(true);

    const approved = (
      await head.post(`${API}/imports/${id}/approve`).expect(200)
    ).body;
    expect(approved).toMatchObject({
      status: 'COMMITTED',
      reviewerName: 'Giám đốc GA 1',
    });
    expect(await leadsWith(own)).toEqual(
      own.map((phone) => ({ phone, assigned_agent_code: FC })),
    );
    // Written as the FC, approved by the director, both audited
    const audits = (
      await ownerDb().query(
        `SELECT action, user_id, meta FROM audit_events
          WHERE entity = 'import' AND entity_id = $1 ORDER BY id`,
        [id],
      )
    ).rows as { action: string; meta: Record<string, unknown> }[];
    expect(audits.map((row) => row.meta.review ?? row.action)).toEqual([
      'SUBMITTED',
      'APPROVED',
      'IMPORT',
    ]);
    await drainOutbox(app);
    expect(await told(fc)).toContainEqual(
      expect.objectContaining({
        data: expect.objectContaining({ kind: 'APPROVED' }),
      }),
    );
    // Decided once
    expect(
      (await admin.post(`${API}/imports/${id}/approve`).expect(409)).body.error,
    ).toBe('import_not_pending');
  });

  it('decided 11/12/2026: a refusal needs a note, writes nothing and shows the note to the uploader', async () => {
    const own = [nextPhone()];
    const id = await checked(fc, own);
    await fc.post(`${API}/imports/${id}/submit`).expect(200);
    // A new file of the FC does not cancel the one waiting (IMP-2 cancels unconfirmed ones only)
    const other = await checked(fc, [nextPhone()]);
    expect((await fc.get(`${API}/imports/${id}`).expect(200)).body.status).toBe(
      'PENDING_REVIEW',
    );

    await admin
      .post(`${API}/imports/${id}/reject`)
      .send({ note: '   ' })
      .expect(400);
    const note = 'Cột Nguồn sai mẫu, sửa theo file mẫu rồi nhập lại.';
    await admin.post(`${API}/imports/${id}/reject`).send({ note }).expect(200);
    const seen = (await fc.get(`${API}/imports/${id}`).expect(200)).body;
    expect(seen).toMatchObject({
      status: 'REJECTED',
      reviewNote: note,
      reviewerName: expect.any(String),
    });
    expect(await leadsWith(own)).toEqual([]);
    expect(
      (
        await ownerDb().query(
          `SELECT count(*)::int AS n FROM import_rows WHERE import_id = $1`,
          [id],
        )
      ).rows[0].n,
    ).toBe(0);
    await head.post(`${API}/imports/${id}/approve`).expect(409);
    await drainOutbox(app);
    expect(await told(fc)).toContainEqual(
      expect.objectContaining({
        data: expect.objectContaining({ kind: 'REJECTED' }),
      }),
    );
    await fc.post(`${API}/imports/${other}/cancel`).expect(204);
  });

  it('decided 11/12/2026: the director’s own file is written at once, and imports.review is never granted to a line role', async () => {
    const own = [nextPhone()];
    const id = await checked(head, own);
    expect(
      (await head.get(`${API}/imports/${id}`).expect(200)).body,
    ).toMatchObject({ canCommit: true, canSubmit: false });
    await head.post(`${API}/imports/${id}/commit`).expect(200);
    expect(await leadsWith(own)).toHaveLength(1);

    const { grants } = (await head.get(`${API}/permissions`).expect(200))
      .body as { grants: Record<string, string[]> };
    await head
      .put(`${API}/permissions`)
      .send({ grants: { ...grants, FC: [...grants.FC, 'imports.review'] } })
      .expect((res) => expect([204, 400]).toContain(res.status));
    const fresh = await as('fc');
    const me = (await fresh.get(`${API}/me`).expect(200)).body as {
      permissions: string[];
    };
    expect(me.permissions).not.toContain('imports.review');
    await head.put(`${API}/permissions`).send({ grants }).expect(204);
  });

  it('TEN-7: another GA’s director cannot see or decide the file', async () => {
    const id = await checked(fc, [nextPhone()]);
    await fc.post(`${API}/imports/${id}/submit`).expect(200);
    await head2.get(`${API}/imports/${id}`).expect(404);
    await head2.post(`${API}/imports/${id}/approve`).expect(404);
    await head2
      .post(`${API}/imports/${id}/reject`)
      .send({ note: 'Không phải GA này' })
      .expect(404);
    expect(
      (await head.get(`${API}/imports/${id}`).expect(200)).body.status,
    ).toBe('PENDING_REVIEW');
  });

  it('decided 23/12/2026: the uploader looks the checked file over row by row, each problem on its column', async () => {
    const good = nextPhone();
    const wrong = '09123';
    const id = await checked(fc, [good, wrong]);
    expect((await fc.get(`${API}/imports/${id}`).expect(200)).body).toMatchObject({
      status: 'VALIDATED',
      hasRows: true,
      canEditRows: false,
    });
    const rows = async (agent: Agent, problems = false) =>
      (
        await agent
          .get(`${API}/imports/${id}/rows`)
          .query({ sheet: SHEET, problems })
          .expect(200)
      ).body as {
        total: number;
        problemRows: number;
        columns: { field: string; header: string }[];
        items: {
          rowNo: number;
          cells: string[];
          problems: { column: string | null; message: string; severity: string }[];
        }[];
      };
    const all = await rows(fc);
    expect(all).toMatchObject({ total: 2, problemRows: 1 });
    expect(all.items[0]).toMatchObject({ rowNo: 2, problems: [] });
    const [problem] = all.items[1].problems;
    expect(problem.severity).toBe('error');
    expect(problem.message).toContain(wrong);
    expect(all.columns.find((column) => column.header === problem.column)?.field).toBe('phone');
    expect(await rows(fc, true)).toMatchObject({ total: 1, problemRows: 1, items: [{ rowNo: 3 }] });

    // CLAUDE.md rule 3: Admin reads neither the phone nor a message quoting it
    const forAdmin = JSON.stringify(await rows(admin));
    expect(forAdmin).not.toContain(wrong);
    expect(forAdmin).not.toContain(good);
    // TEN-7
    const query = { sheet: SHEET };
    await head2.get(`${API}/imports/${id}/rows`).query(query).expect(404);
    await fc.post(`${API}/imports/${id}/cancel`).expect(204);
    expect((await fc.get(`${API}/imports/${id}`).expect(200)).body.hasRows).toBe(false);
  });

  it('decided 11/12/2026: the reviewer corrects a refused row and leaves another out; only the rows kept are written', async () => {
    const [good, fixed, dropped] = [nextPhone(), nextPhone(), nextPhone()];
    const id = await checked(fc, [good, 'so-sai', dropped]);
    await fc.post(`${API}/imports/${id}/submit`).expect(200);
    const rowsOf = async (agent: Agent, problems = false) =>
      (
        await agent
          .get(`${API}/imports/${id}/rows`)
          .query({ sheet: SHEET, problems })
          .expect(200)
      ).body as {
        columns: { field: string; masked: boolean }[];
        total: number;
        items: {
          id: string;
          rowNo: number;
          read: boolean;
          cells: string[];
          problems: { code: string; severity: string }[];
        }[];
      };
    const bad = await rowsOf(head, true);
    expect(bad.total).toBe(1);
    expect(bad.items[0]).toMatchObject({
      rowNo: 3,
      read: false,
      cells: ['so-sai', 'Khách Chờ Duyệt', 'Facebook'],
    });
    expect(bad.items[0].problems.length).toBeGreaterThan(0);
    expect(
      (await head.get(`${API}/imports/${id}`).expect(200)).body.canEditRows,
    ).toBe(true);

    // CLAUDE.md rule 3: Admin reviews with the phones masked, and cannot change them
    const forAdmin = await rowsOf(admin);
    const phoneAt = forAdmin.columns.findIndex((c) => c.field === 'phone');
    expect(forAdmin.columns[phoneAt].masked).toBe(true);
    expect(forAdmin.items[0].cells[phoneAt]).toBe('**********');

    // Only the reviewer changes rows, and only while the file waits
    await fc
      .patch(`${API}/imports/${id}/rows/${bad.items[0].id}`)
      .send({ cells: [fixed, 'Khách Chờ Duyệt', 'Facebook'] })
      .expect(403);
    const edited = (
      await head
        .patch(`${API}/imports/${id}/rows/${bad.items[0].id}`)
        .send({ cells: [fixed, 'Khách Đã Sửa', 'Facebook'] })
        .expect(200)
    ).body;
    expect(edited.sheets[0]).toMatchObject({ found: 3, rejected: 0 });
    expect((await rowsOf(head, true)).total).toBe(0);

    const all = await rowsOf(head);
    const third = all.items.find((row) => row.rowNo === 4)!;
    const removed = (
      await head.delete(`${API}/imports/${id}/rows/${third.id}`).expect(200)
    ).body;
    expect(removed.sheets[0]).toMatchObject({ found: 2, inserted: 2 });

    // An Admin edit with the masked phone keeps the phone of the file
    const second = (await rowsOf(admin)).items.find((row) => row.rowNo === 3)!;
    await admin
      .patch(`${API}/imports/${id}/rows/${second.id}`)
      .send({ cells: second.cells })
      .expect(200);

    await head.post(`${API}/imports/${id}/approve`).expect(200);
    expect(await leadsWith([good, fixed, dropped])).toEqual([
      { phone: good, assigned_agent_code: FC },
      { phone: fixed, assigned_agent_code: FC },
    ]);
    // AUD-4: the audit names the columns changed, never the cells
    const audits = (
      await ownerDb().query(
        `SELECT meta FROM audit_events WHERE entity = 'import' AND entity_id = $1 ORDER BY id`,
        [id],
      )
    ).rows as { meta: Record<string, unknown> }[];
    const edit = audits.find((row) => row.meta.review === 'ROW_EDITED')!;
    expect(edit.meta).toMatchObject({ row: 3 });
    expect(edit.meta.columns).toEqual(
      expect.arrayContaining(['phone', 'fullName']),
    );
    expect(JSON.stringify(edit.meta)).not.toContain(fixed);
    expect(audits.some((row) => row.meta.review === 'ROW_REMOVED')).toBe(true);
    await head.delete(`${API}/imports/${id}/rows/${third.id}`).expect(409);
  });
});
