import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;
interface Option {
  id: string;
  kind: string;
  code: string;
  label: string;
  isOpportunity: boolean;
  isFinal: boolean;
  active: boolean;
  sortOrder: number;
  builtIn: boolean;
  icon: string | null;
}

/** Section 5.3: the lead catalogue (OPT), with required scenarios 13-17 of section 23.2. */
describe('Lead catalogue (e2e)', () => {
  let app: INestApplication;
  let phoneCounter = 0;
  const nextPhone = () => `08${String(20000000 + ++phoneCounter).slice(-8)}`;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const options = async (agent: Agent): Promise<Option[]> =>
    (await agent.get(`${API}/lead-options`).expect(200)).body.items;
  const find = async (agent: Agent, kind: string, code: string) =>
    (await options(agent)).find(
      (item) => item.kind === kind && item.code === code,
    )!;
  const add = (agent: Agent, body: Record<string, unknown>) =>
    agent.post(`${API}/lead-options`).send(body);
  const edit = (agent: Agent, id: string, body: Record<string, unknown>) =>
    agent.patch(`${API}/lead-options/${id}`).send(body);
  const newLead = async (agent: Agent, patch: Record<string, unknown> = {}) =>
    (
      await agent
        .post(`${API}/leads`)
        .send({
          fullName: 'Khách Danh Mục',
          phone: nextPhone(),
          source: 'Facebook',
          consent: false,
          ...patch,
        })
        .expect(201)
    ).body.id as string;
  const updateLead = (
    agent: Agent,
    id: string,
    body: Record<string, unknown>,
  ) => agent.patch(`${API}/leads/${id}`).send(body);
  const rawLead = (id: string) =>
    connection.collection('leads').findOne({ _id: id });

  let head: Agent;
  let admin: Agent;
  let fc: Agent;
  /** Admin as a lead manager: manages and imports leads (leads.manage, leads.import). */
  let marketing: Agent;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    head = await as('head');
    // Decided 10/12/2026: a lost reason comes from the GA's list, which the director keeps
    await head.post(`${API}/lead-options/bulk`).send({ kind: 'lost_reason', labels: ['Đã mua bên khác', 'Hết nhu cầu', 'Không liên lạc được', 'Không đủ tài chính', 'Không còn nhu cầu'] }).expect(201);
    admin = await as('admin');
    fc = await as('fc');
    marketing = await as('admin');
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('test 13 + OPT-2: every GA starts with the system values, readable by everyone (OPT-9)', async () => {
    const items = await options(fc);
    const codes = (kind: string) =>
      items.filter((item) => item.kind === kind).map((item) => item.code);
    expect(codes('interest')).toEqual([
      'NOT_REACHED',
      'UNDETERMINED',
      'NOT_INTERESTED',
      'LIFE',
      'HEALTH_CARD',
    ]);
    expect(codes('care_status')).toEqual([
      'CARING',
      'WON',
      'DROPPED',
      'NOT_INTERESTED',
    ]);
    expect(items.find((item) => item.code === 'LIFE')).toMatchObject({
      label: 'Quan tâm nhân thọ',
      isOpportunity: true,
      isFinal: true,
      builtIn: true,
      active: true,
    });
    expect(items.find((item) => item.code === 'UNDETERMINED')).toMatchObject({
      isOpportunity: false,
      isFinal: false,
    });
    // Concurrent first reads in another GA create each value once
    const other = await as('fc', 2);
    await Promise.all([options(other), options(other), options(other)]);
    expect(
      await connection.collection('leadOptions').countDocuments({
        tenantId: (await connection
          .collection('tenants')
          .findOne({ gaCode: 'GA-HCM' }))!._id,
        builtIn: true,
      }),
    ).toBe(9);
  });

  it('PERM-3: only GA_HEAD and Admin (decided 04/12/2026) edit the catalogue; the API refuses everyone else', async () => {
    const life = await find(head, 'interest', 'LIFE');
    for (const agent of [await as('bm'), await as('um'), fc]) {
      await add(agent, { kind: 'interest', label: 'Thử' }).expect(403);
      await edit(agent, life.id, { label: 'Thử' }).expect(403);
      await agent.delete(`${API}/lead-options/${life.id}`).expect(403);
    }
    expect((await find(head, 'interest', 'LIFE')).label).toBe('Quan tâm nhân thọ');
    // Decided 04/12/2026: Admin adds, renames and deletes a value, as the director does; the value
    // goes again so the catalogue below is the director's
    const made = (
      await add(admin, { kind: 'interest', label: 'Thử Quản Trị' }).expect(201)
    ).body as Option;
    expect(made).toMatchObject({ kind: 'interest', code: 'THU_QUAN_TRI', label: 'Thử Quản Trị' });
    await edit(admin, made.id, { label: 'Thử Quản Trị Sửa' }).expect(200);
    await admin.delete(`${API}/lead-options/${made.id}`).expect(204);
    expect((await options(head)).some((item) => item.id === made.id)).toBe(false);
  });

  it('test 13 + OPT-3 + OPT-12: a GA_HEAD adds a value, its code comes from the label, and leads can carry it', async () => {
    const created = (
      await add(head, {
        kind: 'interest',
        label: '  Quan tâm hưu trí ',
        isOpportunity: true,
      }).expect(201)
    ).body;
    expect(created).toMatchObject({
      kind: 'interest',
      code: 'QUAN_TAM_HUU_TRI',
      label: 'Quan tâm hưu trí',
      isOpportunity: true,
      isFinal: false,
      builtIn: false,
      active: true,
      sortOrder: 6,
    });
    const audit = await connection.collection('auditEvents').findOne({
      entity: 'lead_option',
      entityId: created.id,
      action: 'CREATE',
    });
    expect(audit?.meta).toMatchObject({ code: 'QUAN_TAM_HUU_TRI' });

    const id = await newLead(fc);
    await updateLead(fc, id, { interest: 'QUAN_TAM_HUU_TRI' }).expect(200);
    const lead = await rawLead(id);
    expect(lead?.interest).toBe('QUAN_TAM_HUU_TRI');
    // LEAD-13: an interest the GA added is a classification like any other
    expect(lead?.stage).toBe('CONTACTED');
    expect(lead?.firstContactAt).toBeInstanceOf(Date);

    // A source's code is its label, since files write sources as text
    const source = (
      await add(head, { kind: 'source', label: 'TikTok' }).expect(201)
    ).body;
    expect(source.code).toBe('TikTok');
    // Flags belong to interest only
    const care = (
      await add(head, {
        kind: 'care_status',
        label: 'Hẹn gọi lại',
        isFinal: true,
      }).expect(201)
    ).body;
    expect(care).toMatchObject({ code: 'HEN_GOI_LAI', isFinal: false });
  });

  it('OPT-4: labels that differ only in case or marks are the same value', async () => {
    await add(head, { kind: 'interest', label: 'Quan Tam Huu Tri' }).expect(
      409,
    );
    // A label that turns into a system code collides too
    expect(
      (await add(head, { kind: 'interest', label: 'life' }).expect(409)).body
        .error,
    ).toBe('option_exists');
    await add(head, { kind: 'source', label: 'tiktok' }).expect(409);
    await add(head, { kind: 'interest', label: '!!!' }).expect(400);
    await add(head, { kind: 'interest', label: 'x'.repeat(61) }).expect(400);
    await add(head, { kind: 'bogus', label: 'Thử' }).expect(400);

    const caring = await find(head, 'care_status', 'CARING');
    const renamed = await edit(head, caring.id, { label: 'chốt xịt' }).expect(
      409,
    );
    expect(renamed.body.error).toBe('option_exists');
  });

  it('test 15 + OPT-3: renaming changes the label only; leads keep their code', async () => {
    const id = await newLead(fc);
    await updateLead(fc, id, { interest: 'UNDETERMINED' }).expect(200);
    const option = await find(head, 'interest', 'UNDETERMINED');
    const { body } = await edit(head, option.id, {
      label: 'Cần gọi lại để hỏi',
    }).expect(200);
    expect(body).toMatchObject({
      code: 'UNDETERMINED',
      label: 'Cần gọi lại để hỏi',
    });
    expect((await rawLead(id))?.interest).toBe('UNDETERMINED');
    const audit = await connection.collection('auditEvents').findOne({
      entity: 'lead_option',
      entityId: option.id,
      action: 'UPDATE',
    });
    expect(audit?.meta.before.label).toBe('Chưa xác định');
    expect(audit?.meta.after.label).toBe('Cần gọi lại để hỏi');
  });

  it('decided 29/11/2026: a value carries an icon from the fixed set, which everyone reads', async () => {
    const source = await find(head, 'source', 'Facebook');
    expect(source.icon).toBeNull();
    const { body } = await edit(head, source.id, { icon: 'share-2' }).expect(200);
    expect(body).toMatchObject({ code: 'Facebook', icon: 'share-2' });
    expect((await find(fc, 'source', 'Facebook')).icon).toBe('share-2');
    // Only the set's names, and only the director edits
    await edit(head, source.id, { icon: 'skull' }).expect(400);
    await edit(head, source.id, { icon: '<svg>' }).expect(400);
    await edit(fc, source.id, { icon: 'globe' }).expect(403);
    // null takes it off
    await edit(head, source.id, { icon: null }).expect(200);
    expect((await find(head, 'source', 'Facebook')).icon).toBeNull();
  });

  it('test 15 + OPT-5: system values and values in use cannot be deleted, only hidden', async () => {
    const life = await find(head, 'interest', 'LIFE');
    expect(
      (await head.delete(`${API}/lead-options/${life.id}`).expect(409)).body
        .error,
    ).toBe('option_built_in');

    const used = (
      await add(head, { kind: 'interest', label: 'Quan tâm đầu tư' }).expect(
        201,
      )
    ).body;
    const id = await newLead(fc);
    await updateLead(fc, id, { interest: used.code }).expect(200);
    expect(
      (await head.delete(`${API}/lead-options/${used.id}`).expect(409)).body
        .error,
    ).toBe('option_in_use');

    const unused = (
      await add(head, { kind: 'care_status', label: 'Chờ duyệt' }).expect(201)
    ).body;
    await head.delete(`${API}/lead-options/${unused.id}`).expect(204);
    expect((await options(head)).some((item) => item.id === unused.id)).toBe(
      false,
    );
    expect(
      await connection.collection('auditEvents').countDocuments({
        entity: 'lead_option',
        entityId: unused.id,
        action: 'DELETE',
      }),
    ).toBe(1);
  });

  it('test 14 + OPT-8 + LEAD-15: unknown and hidden values are refused; a hidden value a lead carries stays valid', async () => {
    const id = await newLead(fc);
    expect(
      (await updateLead(fc, id, { interest: 'BOGUS' }).expect(400)).body.error,
    ).toBe('unknown_option');
    expect(
      (await updateLead(fc, id, { careStatus: 'BOGUS' }).expect(400)).body
        .error,
    ).toBe('unknown_option');

    await updateLead(fc, id, { careStatus: 'CARING' }).expect(200);
    const caring = await find(head, 'care_status', 'CARING');
    await edit(head, caring.id, { active: false }).expect(200);
    try {
      // Editing another field of a lead that carries the hidden value works
      await updateLead(fc, id, { province: 'Hà Nội' }).expect(200);
      await updateLead(fc, id, { careStatus: 'CARING' }).expect(200);
      // But nobody can choose it again
      const other = await newLead(fc);
      expect(
        (await updateLead(fc, other, { careStatus: 'CARING' }).expect(400)).body
          .error,
      ).toBe('unknown_option');
      // The hidden value still shows with its label
      expect(await find(fc, 'care_status', 'CARING')).toMatchObject({
        label: 'Đang chăm sóc',
        active: false,
      });
    } finally {
      await edit(head, caring.id, { active: true }).expect(200);
    }
  });

  it('test 16 + OPT-7: a care status the GA added is only a label and never moves the stage', async () => {
    const id = await newLead(fc);
    await updateLead(fc, id, { careStatus: 'HEN_GOI_LAI' }).expect(200);
    let lead = await rawLead(id);
    expect(lead?.careStatus).toBe('HEN_GOI_LAI');
    expect(lead?.stage).toBe('NEW');

    // From a closed lead, a GA label does not reopen it either
    await updateLead(fc, id, {
      careStatus: 'DROPPED',
      lostReason: 'Đã mua bên khác',
    }).expect(200);
    expect((await rawLead(id))?.stage).toBe('LOST');
    await updateLead(fc, id, { careStatus: 'HEN_GOI_LAI' }).expect(200);
    lead = await rawLead(id);
    expect(lead?.stage).toBe('LOST');
    expect(lead?.careStatus).toBe('HEN_GOI_LAI');
  });

  it('test 16 + OPT-6 + LEAD-14: the lock follows the flag of each interest value', async () => {
    const locked = (
      await add(head, {
        kind: 'interest',
        label: 'Đã mua nơi khác',
        isFinal: true,
      }).expect(201)
    ).body;
    const id = await newLead(fc);
    await updateLead(fc, id, { interest: locked.code }).expect(200);
    expect(
      (await fc.get(`${API}/leads/${id}`).expect(200)).body.interestLocked,
    ).toBe(true);
    expect(
      (await updateLead(fc, id, { interest: 'LIFE' }).expect(409)).body.error,
    ).toBe('interest_locked');
    // A lead manager may still change it
    await updateLead(marketing, id, { interest: 'UNDETERMINED' }).expect(200);

    // Clearing the flag on a system value opens it for agents
    const life = await find(head, 'interest', 'LIFE');
    await edit(head, life.id, { isFinal: false }).expect(200);
    try {
      const open = await newLead(fc);
      await updateLead(fc, open, { interest: 'LIFE' }).expect(200);
      await updateLead(fc, open, { interest: 'NOT_REACHED' }).expect(200);
    } finally {
      await edit(head, life.id, { isFinal: true }).expect(200);
    }
  });

  it('OPT-13 + OPT-8 (decided 29/11/2026): a known source keeps its catalogue spelling; a hidden or new one is refused', async () => {
    const id = await newLead(marketing, { source: 'tiktok' });
    expect((await rawLead(id))?.source).toBe('TikTok');

    const tiktok = await find(head, 'source', 'TikTok');
    await edit(head, tiktok.id, { active: false }).expect(200);
    const refused = async (agent: Agent, source: string) =>
      (
        await agent
          .post(`${API}/leads`)
          .send({ fullName: 'A', phone: nextPhone(), source })
          .expect(400)
      ).body.error;
    expect(await refused(marketing, 'TikTok')).toBe('unknown_option');

    // Only the director (or Admin, decided 04/12/2026) adds a source, on "Nguồn gốc lead"; a lead form only picks one
    for (const agent of [marketing, fc, head])
      expect(await refused(agent, 'Hội chợ')).toBe('unknown_option');
    expect((await options(head)).some((item) => item.label === 'Hội chợ')).toBe(
      false,
    );
    await add(head, { kind: 'source', label: 'Hội chợ' }).expect(201);
    // Decided 04/12/2026: the director and Admin; a line manager or an agent may not
    for (const agent of [fc, await as('um')])
      await add(agent, { kind: 'source', label: 'Hội chợ 2' }).expect(403);
    expect(
      (await rawLead(await newLead(fc, { source: 'hội chợ' })))?.source,
    ).toBe('Hội chợ');
  });

  it('decided 09/12/2026: every GA has "KH hội thảo" and "KH thị trường"; a lead picks them, and the director may hide or remove them', async () => {
    for (const agent of [head, await as('head', 2)])
      for (const label of ['KH hội thảo', 'KH thị trường'])
        expect(await find(agent, 'source', label)).toMatchObject({ label, active: true, builtIn: false });
    const id = await newLead(fc, { source: 'KH thị trường' });
    expect((await rawLead(id))?.source).toBe('KH thị trường');
    const seminar = await find(head, 'source', 'KH hội thảo');
    await head.delete(`${API}/lead-options/${seminar.id}`).expect(204);
    // Reading the catalogue again does not bring it back
    expect((await options(head)).some((item) => item.label === 'KH hội thảo')).toBe(false);
  });

  it('OPT-3: a renamed source is found by its new label or its code', async () => {
    await add(head, { kind: 'source', label: 'Hàng xóm' }).expect(201);
    const own = await newLead(fc, { source: 'Hàng xóm' });
    expect((await rawLead(own))?.source).toBe('Hàng xóm');

    const renamed = await find(head, 'source', 'Hàng xóm');
    await edit(head, renamed.id, { label: 'Láng giềng' }).expect(200);
    const before = (await options(head)).filter(
      (item) => item.kind === 'source',
    ).length;
    for (const typed of ['láng giềng', 'Hàng xóm'])
      expect(
        (await rawLead(await newLead(fc, { source: typed })))?.source,
      ).toBe('Hàng xóm');
    expect(
      (await options(head)).filter((item) => item.kind === 'source').length,
    ).toBe(before);
  });

  it('test 17 + IMP-25 + OPT-10: a lead file may use labels the GA renamed or added; its new sources join the catalogue', async () => {
    const HEADERS = [
      'SỐ ĐIỆN THOẠI',
      'TÊN KHÁCH HÀNG',
      'Nguồn',
      'Mã đại lý',
      'Tình Trạng TVV',
      'Trạng Thái Hiện Tại TVV',
    ];
    const renamed = nextPhone();
    const added = nextPhone();
    const synonym = nextPhone();
    const unknown = nextPhone();
    const rows = [
      [renamed, 'Khách Đổi Tên', 'Facebook', FC, 'cần gọi lại để hỏi', null],
      [
        added,
        'Khách Tự Thêm',
        'Triển lãm',
        FC,
        'Quan tâm hưu trí',
        'Hẹn gọi lại',
      ],
      [synonym, 'Khách Từ Đồng Nghĩa', 'facebook', FC, 'Knm', 'Dừng chăm sóc'],
      [unknown, 'Khách Lạ', 'Facebook', FC, 'Quan tâm vũ trụ', null],
    ];
    const { id } = (
      await marketing
        .post(`${API}/imports`)
        .send({
          fileName: 'danh-muc.xlsx',
          snapshotDate: '2026-11-09',
          kind: 'LEADS',
          sheets: [{ name: 'Lead', headers: HEADERS }],
        })
        .expect(201)
    ).body;
    await marketing
      .post(`${API}/imports/${id}/rows`)
      .send({ sheet: 'Lead', rows: rows.map((c, i) => ({ r: i + 2, c })) })
      .expect(200);
    await marketing.post(`${API}/imports/${id}/validate`).expect(200);
    await marketing.post(`${API}/imports/${id}/commit`).expect(200);

    const byPhone = (phone: string) =>
      connection.collection('leads').findOne({ phone });
    expect(await byPhone(renamed)).toMatchObject({ interest: 'UNDETERMINED' });
    expect(await byPhone(added)).toMatchObject({
      interest: 'QUAN_TAM_HUU_TRI',
      careStatus: 'HEN_GOI_LAI',
      source: 'Triển lãm',
    });
    // The system synonyms still work, and the source keeps the catalogue's spelling
    expect(await byPhone(synonym)).toMatchObject({
      interest: 'NOT_REACHED',
      careStatus: 'DROPPED',
      source: 'Facebook',
    });
    expect(await byPhone(unknown)).toBeNull();
    const problems = (
      await marketing
        .get(`${API}/imports/${id}/errors`)
        .query({ pageSize: 50 })
        .expect(200)
    ).body.items as { row: number; code: string }[];
    expect(problems).toContainEqual(
      expect.objectContaining({ row: 5, code: 'invalid_list' }),
    );
    expect(await find(head, 'source', 'Triển lãm')).toMatchObject({
      active: true,
    });
  });

  it('test 15 + TEN-7: GA-2 has its own catalogue and gets 404 for GA-1 values', async () => {
    const head2 = await as('head', 2);
    const ga1Value = await find(head, 'interest', 'QUAN_TAM_HUU_TRI');
    const ga2 = await options(head2);
    expect(ga2.some((item) => item.code === 'QUAN_TAM_HUU_TRI')).toBe(false);
    expect(ga2.find((item) => item.code === 'UNDETERMINED')?.label).toBe(
      'Chưa xác định',
    );
    await edit(head2, ga1Value.id, { label: 'Chiếm' }).expect(404);
    await head2.delete(`${API}/lead-options/${ga1Value.id}`).expect(404);

    // A GA-2 lead cannot take a value only GA-1 has
    const fc2 = await as('fc', 2);
    const id = await newLead(fc2);
    expect(
      (await updateLead(fc2, id, { interest: 'QUAN_TAM_HUU_TRI' }).expect(400))
        .body.error,
    ).toBe('unknown_option');
  });

  it('a platform admin has no tenant catalogue', async () => {
    const platform = request.agent(app.getHttpServer());
    await platform
      .post(`${API}/auth/sign-in/email`)
      .send({
        email: process.env.PLATFORM_ADMIN_EMAIL,
        password: process.env.PLATFORM_ADMIN_PASSWORD,
      })
      .expect(200);
    await platform.get(`${API}/lead-options`).expect(403);
  });
});
