import ExcelJS from 'exceljs';

/**
 * Decided 07/12/2026 (owner): the insurer's product file, in its own columns. The upload screen reads
 * the same headers (frontend/src/lib/contractFile.ts).
 */
export const PRODUCT_FILE_HEADERS = [
  'Số HĐBH',
  'Mã Khách Hàng',
  'Bên mua BH',
  'NĐBH chính',
  'Điện thoại di động',
  'STT SP',
  'Loại sản phẩm',
  'Tên sản phẩm',
  'Người được BH của sản phẩm',
  'Số tiền bảo hiểm',
  'Phí định kỳ/cơ bản định kỳ',
  'Tình trạng sản phẩm',
] as const;
export const PRODUCT_TEMPLATE_NAME = 'GA_CRM_Mau_San_pham.xlsx';

const NUMBERS = new Set<string>([
  'STT SP',
  'Số tiền bảo hiểm',
  'Phí định kỳ/cơ bản định kỳ',
]);
const WIDE = new Set<string>(['Tên sản phẩm', 'Số tiền bảo hiểm']);

const POLICY = [
  '000000123',
  '0000000001',
  'NGUYỄN VĂN MẪU',
  'Nguyễn Văn Mẫu',
  '0900000201',
];
/** One policy with its main product and a rider, as the insurer writes them. */
const SAMPLE = [
  [
    ...POLICY,
    1,
    'BẢO HIỂM CHÍNH',
    'Sản phẩm bảo hiểm Liên kết chung Mẫu',
    'Nguyễn Văn Mẫu',
    500000000,
    12000000,
    'Đang hiệu lực',
  ],
  [
    ...POLICY,
    2,
    'BẢO HIỂM BỔ SUNG',
    'Bảo Hiểm Hỗ Trợ Viện Phí Mẫu',
    'Nguyễn Thị Con',
    'Chi tiết theo điều khoản Hợp đồng',
    1600000,
    'Đang hiệu lực',
  ],
];

/** IMP-11: the product file to fill in, headers on row 1 and two sample rows. */
export async function productTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('San pham', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  PRODUCT_FILE_HEADERS.forEach((name, index) => {
    const column = sheet.getColumn(index + 1);
    column.width = WIDE.has(name) ? 36 : 22;
    // Codes are text, so they keep their leading zeros (DATA-1)
    column.numFmt = NUMBERS.has(name) ? '#,##0' : '@';
  });
  const header = sheet.getRow(1);
  header.values = [...PRODUCT_FILE_HEADERS];
  header.font = { bold: true };
  SAMPLE.forEach((row, index) => {
    sheet.getRow(index + 2).values = row;
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
