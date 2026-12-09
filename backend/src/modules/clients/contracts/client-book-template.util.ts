import ExcelJS from 'exceljs';
import {
  CONTRACT_FILE_HEADERS,
  CONTRACT_HEADER_ROW,
} from './contract-file.constants.js';

/**
 * Decided 10/12/2026 (owner): "Nhập tất cả thông tin khách hàng" takes one workbook with the sheets
 * Khách hàng, Sản phẩm and Loại sản phẩm, as the customer's own file has them. The upload screen
 * finds each sheet by its headers (frontend/src/pages/ClientBookImportPage.tsx).
 */
export const CLIENT_BOOK_TEMPLATE_NAME =
  'GA_CRM_Mau_Nhap_Tat_Ca_Thong_Tin_Khach_Hang.xlsx';

const TYPES = ['BẢO HIỂM CHÍNH', 'SONG HÀNH BẢO VỆ', 'BẢO HIỂM BỔ SUNG'];
const MAIN = 'Sản phẩm bảo hiểm Liên kết chung Mẫu';
const RIDER = 'Bảo Hiểm Hỗ Trợ Viện Phí Mẫu';
/** The policy of the contract template's sample row. */
const POLICY = ['000000123', '0000000001'];
const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE8EEF7' },
};
const TEXT = '@';
/** How far down the list of product types reaches. */
const LIST_ROWS = 5000;
interface RangeRules {
  dataValidations: {
    add(range: string, rule: ExcelJS.DataValidation): void;
  };
}
const MONEY = '#,##0';

interface SheetSpec {
  name: string;
  columns: readonly { header: string; width: number; format?: string }[];
  rows: readonly ExcelJS.CellValue[][];
  /** The column, counted from 1, that takes one of the product types. */
  typeColumn: number;
}

/**
 * The lines of the sample policy: its main product bought twice with other sums (decided 10/12/2026),
 * the "song hành" part of it and a rider for another person.
 */
const LINES: SheetSpec = {
  name: 'Sản phẩm',
  columns: [
    { header: 'Số HĐBH', width: 14 },
    { header: 'Mã Khách Hàng', width: 16 },
    { header: 'STT SP', width: 8, format: '0' },
    { header: 'Loại sản phẩm', width: 22 },
    { header: 'Mã sản phẩm', width: 16 },
    { header: 'Tên sản phẩm', width: 48 },
    { header: 'Người được BH của sản phẩm', width: 26 },
    { header: 'Số tiền bảo hiểm', width: 22, format: MONEY },
    { header: 'Phí định kỳ/cơ bản định kỳ', width: 18, format: MONEY },
    { header: 'Tình trạng sản phẩm', width: 18 },
  ],
  rows: [
    [
      ...POLICY,
      1,
      TYPES[0],
      'BHC-MAU',
      MAIN,
      'Nguyễn Văn Mẫu',
      500000000,
      12000000,
      'Đang hiệu lực',
    ],
    [
      ...POLICY,
      2,
      TYPES[0],
      'BHC-MAU',
      MAIN,
      'Nguyễn Văn Mẫu',
      50000000,
      852500,
      'Đang hiệu lực',
    ],
    [
      ...POLICY,
      3,
      TYPES[1],
      'SH-MAU',
      MAIN,
      'Nguyễn Văn Mẫu',
      100000000,
      1200000,
      'Đang hiệu lực',
    ],
    [
      ...POLICY,
      4,
      TYPES[2],
      'BS-MAU',
      RIDER,
      'Nguyễn Thị Con',
      'Chi tiết theo điều khoản Hợp đồng',
      1600000,
      'Đang hiệu lực',
    ],
  ],
  typeColumn: 4,
};

/** The catalogue: one name sold as two types has a code for each. */
const CATALOGUE: SheetSpec = {
  name: 'Loại sản phẩm',
  columns: [
    { header: 'Mã sản phẩm', width: 18 },
    { header: 'Loại sản phẩm', width: 22 },
    { header: 'Tên sản phẩm', width: 60 },
    { header: 'Mã sản phẩm gốc', width: 18 },
  ],
  rows: [
    ['BHC-MAU', TYPES[0], MAIN, null],
    ['SH-MAU', TYPES[1], MAIN, null],
    ['BS-MAU', TYPES[2], RIDER, null],
  ],
  typeColumn: 2,
};

const GUIDE = [
  'Cách điền file nhập tất cả thông tin khách hàng',
  '',
  'Khách hàng: mỗi dòng một hợp đồng, tiêu đề cột ở dòng 6, dữ liệu từ dòng 7 (như file danh sách hợp đồng của Success). Dòng 2 và 3 là ngày báo cáo và FC.',
  'Sản phẩm: mỗi dòng một sản phẩm của một hợp đồng. Số HĐBH nối với sheet Khách hàng; Số HĐBH và STT SP nhận ra từng dòng, nên một sản phẩm mua hai lần trên cùng hợp đồng là hai dòng.',
  'Loại sản phẩm: mỗi mã một dòng. Sheet Sản phẩm nối với sheet này bằng Mã sản phẩm. Mã sản phẩm gốc: điền khi mã là thế hệ khác của một mã đã có, để người duyệt gộp.',
  'Mã danh mục chưa có, hoặc có nhưng khác tên, loại, không chặn file: hợp đồng vẫn nhập với mã trong file, và mã chờ Giám đốc GA hoặc Quản trị viên duyệt ở mục "Mã sản phẩm chờ duyệt".',
  'Mỗi hợp đồng mang mã của sản phẩm BẢO HIỂM CHÍNH của nó; các dòng SONG HÀNH BẢO VỆ và BẢO HIỂM BỔ SUNG là sản phẩm con của nó.',
  'Số HĐBH (9 chữ số) và Mã Khách Hàng (10 chữ số) là chữ, giữ số 0 ở đầu. Dữ liệu mẫu là giả, hãy xóa trước khi điền.',
];

const styleHeader = (row: ExcelJS.Row) => {
  row.font = { bold: true };
  row.alignment = { vertical: 'middle', wrapText: true };
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
  });
};

/** A sheet with its headers on row 1, frozen, and a list of the product types to pick from. */
function addSheet(workbook: ExcelJS.Workbook, spec: SheetSpec): void {
  const sheet = workbook.addWorksheet(spec.name, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  spec.columns.forEach(({ width, format }, index) => {
    const column = sheet.getColumn(index + 1);
    column.width = width;
    // Codes are text, so they keep their leading zeros (DATA-1)
    column.numFmt = format ?? TEXT;
  });
  sheet.getRow(1).values = spec.columns.map((column) => column.header);
  styleHeader(sheet.getRow(1));
  spec.rows.forEach((row, index) => {
    sheet.getRow(index + 2).values = row;
  });
  const letter = sheet.getColumn(spec.typeColumn).letter;
  // One rule over the column, not one per cell: exceljs writes a range key as it is (not in its types)
  (sheet as unknown as RangeRules).dataValidations.add(
    `${letter}2:${letter}${LIST_ROWS}`,
    { type: 'list', allowBlank: true, formulae: [`"${TYPES.join(',')}"`] },
  );
}

/**
 * IMP-11: the contract template as the sheet Khách hàng (the 30 columns of the client file), then
 * the sheets Sản phẩm, Loại sản phẩm and a short guide (decided 09/12/2026, confirmed 10/12/2026).
 */
export async function clientBookTemplate(contracts: Buffer): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(contracts as unknown as ArrayBuffer);
  const clients = workbook.worksheets[0];
  clients.name = 'Khách hàng';
  styleHeader(clients.getRow(CONTRACT_HEADER_ROW));
  addSheet(workbook, LINES);
  addSheet(workbook, CATALOGUE);
  const guide = workbook.addWorksheet('Hướng dẫn');
  guide.getColumn(1).width = 120;
  GUIDE.forEach((text, index) => {
    const cell = guide.getCell(index + 1, 1);
    cell.value = text;
    cell.alignment = { wrapText: true, vertical: 'top' };
  });
  guide.getCell(1, 1).font = { bold: true, size: 13 };
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
