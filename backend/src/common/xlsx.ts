import type { Response } from 'express';

export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Sends a workbook a person asked to download (an export). The name is plain ASCII. */
export function sendXlsx(
  res: Response,
  fileName: string,
  content: Buffer,
): void {
  res
    .setHeader('Content-Type', XLSX_MIME)
    .setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
    .send(content);
}

/** DATA-2: a moment as the day people write in files, dd/mm/yyyy in Vietnam time. */
export function fileDate(value: Date): string {
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  })
    .format(value)
    .split('-');
  return `${day}/${month}/${year}`;
}
