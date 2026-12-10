import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const SHEET = '01_Agents';
const HEADERS = [
  'Quản lý',
  'Tư vấn tài chính',
  'Giới tính',
  'Ngày sinh',
  'Trạng thái',
  'Điện thoại',
  'Ngày bắt đầu hoạt động',
  'Ngày chấm dứt hoạt động',
  'office_code',
];
const ACTIVE = 'Đang hoạt động';
type Agent = ReturnType<typeof request.agent>;
type Cell = string | number | null;

describe('Agent tree and imports: sheet plan (e2e)', () => {
  let app: INestApplication;

  const signIn = async (email: string, password = PASSWORD) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email, password })
      .expect(200);
    return agent;
  };

  const startImport = async (
    agent: Agent,
    sheets: { name: string; headers: string[] }[] = [
      { name: SHEET, headers: HEADERS },
    ],
    scope = 'AGENTS',
  ) => {
    const res = await agent
      .post(`${API}/imports`)
      .send({
        fileName: 'cay-dai-ly.xlsx',
        snapshotDate: '2026-11-06',
        kind: 'SUCCESS',
        scope,
        sheets,
      })
      .expect(201);
    return res.body as {
      id: string;
      scope: string;
      sheets: {
        name: string;
        status: string;
        reason?: string;
        present: number[];
        fields: string[];
        missingRequired: string[];
        banned: string[];
      }[];
    };
  };

  const sendRows = (agent: Agent, id: string, rows: Cell[][], first = 2) =>
    agent
      .post(`${API}/imports/${id}/rows`)
      .send({
        sheet: SHEET,
        rows: rows.map((c, index) => ({ r: first + index, c })),
      })
      .expect(200);

  const errorsOf = async (agent: Agent, id: string) =>
    (
      await agent
        .get(`${API}/imports/${id}/errors`)
        .query({ pageSize: 500 })
        .expect(200)
    ).body.items as {
      row: number;
      code: string;
      column: string | null;
      recordKey: string | null;
      severity: string;
      messageVi: string;
    }[];

  const getAgent = async (agent: Agent, code: string) =>
    (await agent.get(`${API}/agents/${code}`).expect(200)).body;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('sheet plan', () => {
    it('IMP-4: a missing column blocks only its sheet, and says which', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const { id, sheets } = await startImport(head, [
        { name: SHEET, headers: ['Tư vấn tài chính', 'Quản lý'] },
        { name: '02_Clients', headers: ['Mã khách hàng'] },
        { name: '06_Production_Monthly', headers: ['z'] },
        { name: '12_Lookups', headers: ['x'] },
        { name: 'Sheet1', headers: ['y'] },
      ]);
      expect(sheets.map(({ name, status }) => [name, status])).toEqual([
        [SHEET, 'BLOCKED'],
        ['02_Clients', 'IGNORED'],
        ['06_Production_Monthly', 'LATER'],
        ['12_Lookups', 'IGNORED'],
        ['Sheet1', 'IGNORED'],
      ]);
      // Decided 30/11/2026: 02_Clients belongs to "Nhập khách hàng", so this import leaves it out
      expect(sheets[1]).toMatchObject({ reason: 'other_scope', fields: [] });
      expect(sheets[0]).toMatchObject({
        reason: 'missing_required_column',
        missingRequired: ['Trạng thái', 'Ngày bắt đầu hoạt động'],
      });
      const errors = await errorsOf(head, id);
      expect(errors.map((item) => item.code)).toEqual([
        'missing_required_column',
        'missing_required_column',
      ]);
      expect(errors[0].messageVi).toContain('"Trạng thái"');

      const refused = await head
        .post(`${API}/imports/${id}/rows`)
        .send({ sheet: SHEET, rows: [{ r: 2, c: [] }] })
        .expect(409);
      expect(refused.body.error).toBe('sheet_not_ready');
      await head
        .post(`${API}/imports/${id}/rows`)
        .send({ sheet: '02_Clients', rows: [{ r: 2, c: [] }] })
        .expect(409);
    });

    it('test 29: banned columns are reported and never mapped to a field', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const { id, sheets } = await startImport(head, [
        {
          name: SHEET,
          headers: ['Số CCCD', ...HEADERS, 'Tài khoản ngân hàng'],
        },
      ]);
      expect(sheets[0].status).toBe('READY');
      expect(sheets[0].banned).toEqual(['Số CCCD', 'Tài khoản ngân hàng']);
      expect(sheets[0].present[0]).toBe(1);
      expect(sheets[0].present).not.toContain(0);
      const errors = await errorsOf(head, id);
      expect(errors[0]).toMatchObject({
        row: 1,
        code: 'banned_column',
        severity: 'error',
      });
    });

    it('accepts headers in any order, case and spacing', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const { id, sheets } = await startImport(head, [
        {
          name: '01_agents',
          headers: [
            '  NGÀY BẮT ĐẦU  HOẠT ĐỘNG',
            'trạng thái',
            'tư vấn tài chính',
            'QUẢN LÝ',
          ],
        },
      ]);
      expect(sheets[0].name).toBe(SHEET);
      expect(sheets[0].status).toBe('READY');
      await sendRows(head, id, [
        ['05/05/2024', ACTIVE, 'FC: 00100600-Đảo Cột', ''],
      ]);
      await head.post(`${API}/imports/${id}/validate`).expect(200);
      await head.post(`${API}/imports/${id}/commit`).expect(200);
      expect((await getAgent(head, '00100600')).startDate).toBe('2024-05-05');
    });

    it('AGT-4 (changed 11/12/2026): staff never import the agent file and cannot be granted it; Admin with no code may', async () => {
      // The tree permission is not offered to line roles any more
      const head = await signIn(demoEmail(1, 'head'));
      const matrix = (await head.get(`${API}/permissions`).expect(200))
        .body as {
        grants: Record<string, string[]>;
        catalog: string[];
      };
      expect(matrix.catalog).not.toContain('imports.agent_tree');
      await head
        .put(`${API}/permissions`)
        .send({
          grants: {
            ...matrix.grants,
            BM: [...matrix.grants.BM, 'imports.agent_tree'],
          },
        })
        .expect(204);
      expect(
        (
          (await head.get(`${API}/permissions`).expect(200)).body as {
            grants: Record<string, string[]>;
          }
        ).grants.BM,
      ).not.toContain('imports.agent_tree');

      const bm = await signIn(demoEmail(1, 'bm'));
      await bm
        .post(`${API}/imports`)
        .send({
          fileName: 'cay-dai-ly.xlsx',
          kind: 'SUCCESS',
          scope: 'AGENTS',
          sheets: [{ name: SHEET, headers: HEADERS }],
        })
        .expect(403);
      // Decided 04/12/2026: Admin holds every permission but the AI settings, the tree included,
      // so an Admin with no code may import this sheet
      const email = demoEmail(1, 'admin');
      const { agentCode } = (await connection
        .collection('users')
        .findOne({ email })) as { agentCode: string };
      await connection
        .collection('users')
        .updateOne({ email }, { $set: { agentCode: null } });
      try {
        const admin = await signIn(email);
        expect((await startImport(admin)).sheets[0].status).toBe('READY');
      } finally {
        await connection
          .collection('users')
          .updateOne({ email }, { $set: { agentCode } });
      }
    });
  });
});
