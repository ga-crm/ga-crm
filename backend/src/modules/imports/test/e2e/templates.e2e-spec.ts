import type { INestApplication } from '@nestjs/common';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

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

describe('Agent tree and imports: templates (e2e)', () => {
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

  /** The usual way through: start, send, validate. Returns the import ready to confirm. */
  const staged = async (agent: Agent, rows: Cell[][]) => {
    const { id } = await startImport(agent);
    await sendRows(agent, id, rows);
    const validated = await agent
      .post(`${API}/imports/${id}/validate`)
      .expect(200);
    return { id, preview: validated.body, sheet: validated.body.sheets[0] };
  };

  const getAgent = async (agent: Agent, code: string) =>
    (await agent.get(`${API}/agents/${code}`).expect(200)).body;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('template', () => {
    const download = async (agent: Agent, file = 'AGENTS.xlsx') => {
      const res = await agent
        .get(`${API}/imports/templates/${file}`)
        .buffer(true)
        .parse((response, callback) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(res.body as never);
      return { workbook, res };
    };

    it('decided 30/11/2026: each "Dữ liệu" screen downloads only its own sheets, and there is no full template', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const clients = await download(head, 'CLIENTS.xlsx');
      expect(clients.res.get('Content-Disposition')).toContain(
        'GA_CRM_Mau_Nhap_Khach_Hang.xlsx',
      );
      expect(
        clients.workbook.worksheets
          .map((sheet) => sheet.name)
          .filter((name) => /^0[1-9]_/.test(name)),
      ).toEqual([
        '02_Clients',
        '03_Policies',
        '04_Policy_Products',
        '05_Applications',
      ]);
      const agents = await download(head, 'AGENTS.xlsx');
      expect(
        agents.workbook.worksheets
          .map((sheet) => sheet.name)
          .filter((name) => /^0[1-9]_/.test(name)),
      ).toEqual([SHEET]);
      const activities = await download(head, 'ACTIVITIES.xlsx');
      expect(activities.res.get('Content-Disposition')).toContain(
        'GA_CRM_Mau_Nhap_Hoat_Dong.xlsx',
      );
      expect(
        activities.workbook.worksheets
          .map((sheet) => sheet.name)
          .filter((name) => /^0[1-9]_/.test(name)),
      ).toEqual(['07_Activities']);
      await head.get(`${API}/imports/templates/OTHER.xlsx`).expect(404);
      await head.get(`${API}/imports/templates/SUCCESS.xlsx`).expect(404);
    });

    it('IMP-11: is a real workbook with instructions, lookups and text columns', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const { workbook, res } = await download(head);
      expect(res.get('Content-Type')).toContain('spreadsheetml');
      expect(res.get('Content-Disposition')).toContain('.xlsx');
      expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
        '00_README',
        SHEET,
        '12_Lookups',
      ]);

      const sheet = workbook.getWorksheet(SHEET)!;
      expect((sheet.getRow(1).values as string[]).slice(1)).toEqual(HEADERS);
      // IMP-6: text format is what keeps leading zeros when people type into the file
      expect(sheet.getCell('A50').numFmt).toBe('@');
      expect(sheet.getCell('E2').dataValidation?.type).toBe('list');
      expect(sheet.getCell('E2').dataValidation?.formulae?.[0]).toContain(
        '12_Lookups',
      );
      expect(workbook.getWorksheet('12_Lookups')!.getCell('A2').value).toBe(
        ACTIVE,
      );
      const readme = JSON.stringify(
        workbook.getWorksheet('00_README')!.getSheetValues(),
      );
      for (const header of HEADERS) expect(readme).toContain(header);
    });

    it('test 28: the template as downloaded imports with no errors', async () => {
      const head = await signIn(demoEmail(2, 'head'));
      const { workbook } = await download(head);
      const sheet = workbook.getWorksheet(SHEET)!;
      const rows: Cell[][] = [];
      sheet.eachRow((row, number) => {
        if (number === 1) return;
        rows.push(
          HEADERS.map((_, index) => {
            const value = row.getCell(index + 1).value;
            return value === null ? '' : (value as string);
          }),
        );
      });
      expect(rows.length).toBe(3);

      const { id, preview, sheet: counts } = await staged(head, rows);
      expect(preview.errorsTotal).toBe(0);
      expect(preview.warningsTotal).toBe(0);
      expect(counts).toMatchObject({ found: 3, inserted: 3, rejected: 0 });
      await head.post(`${API}/imports/${id}/commit`).expect(200);
      expect(await getAgent(head, '9000001')).toMatchObject({
        ancestors: ['9000000', '9000002'],
        name: 'Nguyễn Thị A',
        rank: 'FC',
        status: ACTIVE,
        startDate: '2024-02-01',
        dob: '1990-01-15',
      });
    });

    it('is refused to anyone without imports.upload', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const { grants } = (await head.get(`${API}/permissions`).expect(200))
        .body;
      const withoutUpload = {
        ...grants,
        FC: grants.FC.filter((item: string) => item !== 'imports.upload'),
      };
      await head
        .put(`${API}/permissions`)
        .send({ grants: withoutUpload })
        .expect(204);
      const fc = await signIn(demoEmail(1, 'fc'));
      await fc.get(`${API}/imports/templates/CLIENTS.xlsx`).expect(403);
      await fc.post(`${API}/imports`).send({}).expect(403);
      await fc.get(`${API}/imports`).expect(403);
      await head.put(`${API}/permissions`).send({ grants }).expect(204);
    });

    it('answers 404 for any other template name', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      await head.get(`${API}/imports/templates/OTHER.xlsx`).expect(404);
    });
  });
});
