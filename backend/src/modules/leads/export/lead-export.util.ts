import ExcelJS from 'exceljs';
import {
  LEAD_FILE_HEADERS,
  LEAD_FILE_SHEET,
  LEAD_FILE_WIDTHS,
} from './lead-file.constants.js';

const TEXT_FORMAT = '@';

/**
 * The lead file as a workbook: one sheet, the 11 headers on row 1 (bold, wrapped, frozen), then one
 * row per lead. Every column is text, which is what keeps a phone's leading zero (IMP-6).
 */
export async function leadWorkbook(
  rows: readonly (readonly string[])[],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(LEAD_FILE_SHEET, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  LEAD_FILE_HEADERS.forEach((_, index) => {
    const column = sheet.getColumn(index + 1);
    column.width = LEAD_FILE_WIDTHS[index];
    column.numFmt = TEXT_FORMAT;
  });
  const header = sheet.addRow([...LEAD_FILE_HEADERS]);
  header.font = { bold: true };
  header.alignment = { vertical: 'middle', wrapText: true };
  for (const row of rows) sheet.addRow([...row]);
  // The progress column holds several lines
  sheet.getColumn(LEAD_FILE_HEADERS.length).alignment = {
    vertical: 'top',
    wrapText: true,
  };
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
