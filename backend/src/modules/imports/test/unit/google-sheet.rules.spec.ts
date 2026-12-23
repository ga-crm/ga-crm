import { describe, expect, it } from 'vitest';
import {
  choosable,
  columnsByName,
  findHeaderRow,
  headersAt,
  locate,
  parseSheetLink,
  readsDayFirst,
  toCell,
} from '../../google-sheet-reading/google-sheet-layout.rules.js';
import {
  cellLink,
  columnLetters,
  hashFor,
  keptRows,
  rowHash,
  rowsFrom,
  rowsToCheck,
} from '../../google-sheet-reading/google-sheet-rows.rules.js';
import {
  RECORD_FIELDS,
  SHEET_COLUMNS,
} from '../../google-sheet-reading/google-sheet-columns.data.js';
import {
  agentNamed,
  clientParts,
  linkedColumn,
} from '../../google-sheet-reading/google-sheet-parts.rules.js';
import { maskDigits } from '../../google-sheet/google-sheet.view.js';
import { LEADS_SHEET } from '../../templates/lead-sheet.data.js';

const COLUMNS = LEADS_SHEET.columns;
const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';

describe('Google Sheet layout (decided 23/12/2026)', () => {
  it('reads the sheet and tab of a pasted link, and nothing but Google Sheets links', () => {
    expect(
      parseSheetLink(
        ` https://docs.google.com/spreadsheets/d/${ID}/edit?usp=sharing#gid=42 `,
      ),
    ).toEqual({ spreadsheetId: ID, tabId: 42 });
    expect(
      parseSheetLink(`https://docs.google.com/spreadsheets/u/0/d/${ID}`),
    ).toEqual({ spreadsheetId: ID });
    for (const link of [
      `https://evil.example/spreadsheets/d/${ID}`,
      `http://docs.google.com/spreadsheets/d/${ID}`,
      `https://docs.google.com/document/d/${ID}/edit`,
      `https://docs.google.com/spreadsheets/d/${ID}..%2F..`,
      ID,
    ])
      expect(parseSheetLink(link)).toBeNull();
  });

  it('IMP-23: finds the header row, with the names under a merged group', () => {
    const head = [
      ['DANH SÁCH LEAD THÁNG 12'],
      ['TÊN KHÁCH HÀNG', 'SỐ ĐIỆN THOẠI', 'THÔNG TIN THÊM', ''],
      ['', '', 'EMAIL', 'TUỔI'],
      ['Lê An', '0900000101', 'a@example.com', '35'],
    ];
    const merges = [{ r: 2, s: 2, e: 3 }];
    expect(findHeaderRow(head, merges, COLUMNS)).toBe(2);
    const { headers, lastRow } = headersAt(head, 2, merges, COLUMNS);
    expect(headers).toEqual([
      'TÊN KHÁCH HÀNG',
      'SỐ ĐIỆN THOẠI',
      'EMAIL',
      'TUỔI',
    ]);
    // The first lead is on row 4, not on the row of the names
    expect(lastRow).toBe(3);
    expect(
      columnsByName(headers, COLUMNS).map((column) => column.field),
    ).toEqual(['fullName', 'phone', 'email', 'age']);
  });

  it('PDP-1: a column of ID card or bank numbers cannot be picked', () => {
    expect(
      choosable(
        ['TÊN KHÁCH HÀNG', 'CCCD', '', 'Số tài khoản'],
        'LEADS',
        COLUMNS,
      ),
    ).toEqual([{ index: 0, header: 'TÊN KHÁCH HÀNG' }]);
  });

  it('follows a column that moved, and names one that was renamed', () => {
    const linked = [
      { field: 'fullName', header: 'TÊN KHÁCH HÀNG', index: 0 },
      { field: 'phone', header: 'SỐ ĐIỆN THOẠI', index: 1 },
    ];
    expect(locate(linked, ['STT', 'Tên khách hàng', 'SĐT'])).toEqual({
      columns: [{ field: 'fullName', header: 'TÊN KHÁCH HÀNG', index: 1 }],
      missing: ['SỐ ĐIỆN THOẠI'],
    });
  });

  it('takes the dates of a Vietnamese sheet only (decided 24/12/2026)', () => {
    expect(['vi_VN', 'vi', 'en_US', 'en_GB', '', 'vie'].map(readsDayFirst)).toEqual(
      [true, true, false, false, false, false],
    );
  });

  it('reads cells as a file would give them', () => {
    // 20/12/2026 as Google stores it
    expect(toCell('date', 46376)).toBe('20/12/2026');
    expect(toCell('date', '32/13/2026')).toBe('32/13/2026');
    // The zero Google drops from a phone typed as a number
    expect(toCell('phone', 912345678)).toBe('0912345678');
    expect(toCell('phone', '912345678')).toBe('912345678');
    expect(toCell('int', 35)).toBe(35);
    expect(toCell('text', '#N/A')).toBeNull();
    expect(toCell('text', '  ')).toBeNull();
  });
});

describe('Google Sheet rows (decided 23/12/2026)', () => {
  const rows = rowsFrom(
    ['fullName', 'phone', 'source'],
    [
      ['An', null, 'Bình', 'Chi'],
      ['0900000101', null, '0900000102'],
      ['Facebook', 'Facebook'],
    ],
    5,
    RECORD_FIELDS.LEADS,
  );
  const FIELDS = ['fullName', 'phone', 'source'];
  const hash = (row: (typeof rows)[number]) => rowHash(row, FIELDS);

  it('leaves out a row with neither name nor phone, and keeps the row numbers', () => {
    expect(rows.map((row) => row.r)).toEqual([5, 7, 8]);
    expect(rows[2].cells).toEqual({
      fullName: 'Chi',
      phone: null,
      source: null,
    });
  });

  it('checks only what changed, wherever the row moved to', () => {
    const taken = new Set(rows.map(hash));
    expect(rowsToCheck(rows, taken, 'LEADS', FIELDS)).toEqual([]);
    const moved = { ...rows[0], r: 90 };
    const edited = { ...rows[1], cells: { ...rows[1].cells, source: 'Zalo' } };
    expect(rowsToCheck([moved, edited], taken, 'LEADS', FIELDS)).toEqual([
      edited,
    ]);
  });

  it('a sheet linked again with other columns is only read where a row changed (decided 24/12/2026)', () => {
    const now = ['phone', 'fullName', 'age'];
    const taken = new Set(rows.map((row) => hashFor(hash(row), FIELDS, now)));
    const aged = rows.map((row) => ({
      ...row,
      cells: { ...row.cells, age: row.r === 7 ? 30 : null },
    }));
    expect(rowsToCheck(aged, taken, 'LEADS', now)).toEqual([aged[1]]);
  });

  it('IMP-26: keeps naming the edited rows the CRM did not follow, wherever they moved', () => {
    const [an, binh, chi] = rows;
    const first = keptRows([], rows, new Set([binh]), new Set([7]), FIELDS);
    expect(first).toEqual([{ row: 7, hash: hash(binh) }]);
    const moved = { ...binh, r: 20 };
    expect(
      keptRows(first, [an, chi, moved], new Set(), new Set(), FIELDS),
    ).toEqual([{ row: 20, hash: hash(binh) }]);
    // Dated again, it is another row, and the CRM follows it
    const dated = { ...binh, cells: { ...binh.cells, source: 'Zalo' } };
    expect(
      keptRows(first, [an, dated], new Set([dated]), new Set(), FIELDS),
    ).toEqual([]);
  });

  it('IMP-9: brings back an old row whose phone a new one repeats', () => {
    const taken = new Set([hash(rows[0])]);
    const again = { r: 9, cells: { fullName: 'An 2', phone: '+84900000101' } };
    expect(rowsToCheck([rows[0], again], taken, 'LEADS', FIELDS)).toEqual([
      rows[0],
      again,
    ]);
  });

  it('names a cell as Google Sheets does', () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columnLetters)).toEqual([
      'A',
      'Z',
      'AA',
      'AZ',
      'BA',
      'ZZ',
      'AAA',
    ]);
    expect(cellLink(ID, 7, 'D12')).toBe(
      `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=7&range=D12`,
    );
  });

  it('CLAUDE.md rule 3: hides phones in the row preview', () => {
    expect(maskDigits('Lê An, 0900 000 101, 12/2026')).toBe(
      'Lê An, **********, 12/2026',
    );
  });
});

describe('Google Sheet of clients (decided 24/12/2026)', () => {
  const FILE = [
    'STT',
    'Số HĐBH',
    'Bên mua BH',
    'NĐBH chính',
    'Tình trạng',
    'Mã Khách Hàng',
    'Lịch sử chăm sóc',
    'Tên FC',
  ];

  it('knows each column once, and the names of the insurer file', () => {
    const fields = SHEET_COLUMNS.CLIENTS.map((column) => column.field);
    expect(new Set(fields).size).toBe(fields.length);
    expect(
      columnsByName(FILE, SHEET_COLUMNS.CLIENTS).map(({ field }) => field),
    ).toEqual([
      'policyNo',
      'name',
      'insuredName',
      'status',
      'clientCode',
      'careInfo',
      'agentValue',
    ]);
  });

  it('PDP-2: offers no health column, unlike a lead sheet', () => {
    const headers = ['Tình trạng sức khỏe', 'Đã cập nhật Căn cước'];
    expect(choosable(headers, 'CLIENTS', SHEET_COLUMNS.CLIENTS)).toEqual([
      { index: 1, header: 'Đã cập nhật Căn cước' },
    ]);
  });

  it('DATA-1: gives a code typed as a number its zeros back, and leaves a typed text', () => {
    expect(toCell('clientKey', 12345678)).toBe('0012345678');
    expect(toCell('policyKey', 1)).toBe('000000001');
    expect(toCell('policyKey', '1')).toBe('1');
    expect(toCell('percent', 0.6)).toBe(0.6);
    expect(toCell('yesNo', true)).toBe('Có');
    // 20/12/2026 08:11
    expect(toCell('datetime', 46376 + 491 / 1440)).toBe('20/12/2026 08:11');
  });

  it('IMP-6: finds the agent of a code typed as a number, when it fits one only', () => {
    const agents = [
      { agentCode: '00100004', name: 'Trang' },
      { agentCode: '0200', name: 'An' },
      { agentCode: '00200', name: 'Minh' },
    ];
    expect(agentNamed('100004', agents)).toBe('00100004');
    expect(agentNamed('Minh', agents)).toBe('00200');
    expect(agentNamed('200', agents)).toBeNull();
    expect(agentNamed('Chị Lạ', agents)).toBeNull();
  });

  it('splits a row into a policy and, once per client, a client', () => {
    const columns = columnsByName(FILE, SHEET_COLUMNS.CLIENTS);
    const row = (r: number, policyNo: string, agent: string) => ({
      r,
      cells: {
        policyNo,
        name: 'Khách',
        clientCode: '0000000001',
        agentValue: agent,
      },
    });
    const rows = [row(2, '000000001', 'Trang'), row(3, '000000002', 'Minh')];
    const other = row(4, '000000003', 'Minh');
    other.cells.name = 'Khách Khác Tên';
    const [clients, policies] = clientParts(
      FILE.length,
      columns,
      rows,
      [...rows, other],
      (cell) => (cell === 'Trang' ? '00100004' : cell),
    );
    // Row 4 changed nothing, but says something else of the client
    expect(clients.rows.map(({ r }) => r)).toEqual([2, 4]);
    expect(clients.headers[7]).toBe('');
    expect(policies.rows.map(({ cells }) => cells.agentCode)).toEqual([
      '00100004',
      'Minh',
    ]);
    // A header stands where its column is in the sheet, so a problem names the cell
    expect(policies.headers[5]).toBe('Mã KH BMBH');
    expect(linkedColumn('CLIENTS', '03_Policies', 'Mã KH BMBH')).toEqual({
      field: 'clientCode',
      target: 'holderClientCode',
    });
  });

  it('brings back the other rows of a changed policy, not those of its client', () => {
    const row = (r: number, policyNo: string) => ({
      r,
      cells: { policyNo, clientCode: '0000000001', status: String(r) },
    });
    const [a, b, c] = [
      row(2, '000000001'),
      row(3, '000000001'),
      row(4, '000000002'),
    ];
    const fields = ['policyNo', 'clientCode', 'status'];
    const taken = new Set([a, c].map((item) => rowHash(item, fields)));
    expect(rowsToCheck([a, b, c], taken, 'CLIENTS', fields)).toEqual([a, b]);
  });
});
