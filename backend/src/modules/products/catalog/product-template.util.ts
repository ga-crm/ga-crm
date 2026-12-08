import ExcelJS from 'exceljs';

export const CATEGORY_TEMPLATE_NAME = 'GA_CRM_Mau_Loai_san_pham.xlsx';

/**
 * Decided 09/12/2026 (owner): the columns of the customer's category file that are read; the upload
 * screen reads the same headers (frontend/src/lib/productFile.ts).
 */
const COLUMNS = [
  { header: 'Mã sản phẩm', width: 24 },
  { header: 'Loại sản phẩm', width: 26 },
  { header: 'Tên sản phẩm', width: 70 },
] as const;
/** One name sold as two types has a code for each. */
const SAMPLE = [
  ['BHC-MAU', 'BẢO HIỂM CHÍNH', 'Sản phẩm bảo hiểm Liên kết chung Mẫu'],
  ['SH-MAU', 'SONG HÀNH BẢO VỆ', 'Sản phẩm bảo hiểm Liên kết chung Mẫu'],
  ['BS-MAU', 'BẢO HIỂM BỔ SUNG', 'Bảo Hiểm Hỗ Trợ Viện Phí Mẫu'],
];

/** IMP-11: the category file to fill in, headers on row 1 and three sample rows. */
export async function categoryTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Loai san pham', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  COLUMNS.forEach(({ width }, index) => {
    const column = sheet.getColumn(index + 1);
    column.width = width;
    // Codes are text, so they keep their leading zeros (DATA-1)
    column.numFmt = '@';
  });
  const header = sheet.getRow(1);
  header.values = COLUMNS.map((column) => column.header);
  header.font = { bold: true };
  SAMPLE.forEach((row, index) => {
    sheet.getRow(index + 2).values = row;
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
