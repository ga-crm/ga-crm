import ExcelJS from 'exceljs';
import { fileDate } from '../../../common/xlsx.js';
import type { ContractRow } from './contract.view.js';
import {
  CONTRACT_FILE_HEADERS,
  CONTRACT_FILE_TITLE,
  CONTRACT_HEADER_ROW,
} from './contract-file.constants.js';

const DATE_FORMAT = 'dd/mm/yyyy';
const MONEY_FORMAT = '#,##0';
const TEXT_FORMAT = '@';

/** What the lines above the table say (A10, 03/12/2026). */
export interface ContractFileHead {
  reportDate: Date;
  /** "FC: <code> - <name>", or "FC: Tất cả" when the file holds more than one agent's policies. */
  agent: { code: string; name: string | null } | null;
}

/** A `YYYY-MM-DD` day as an Excel date at midnight UTC, so it shows the same day everywhere. */
const day = (value: string | null): Date | null =>
  value ? new Date(`${value}T00:00:00Z`) : null;
const yesNo = (value: boolean | null, no = 'Không'): string =>
  value === null ? '' : value ? 'Có' : no;
const moment = (value: Date | string | null): string => {
  if (!value) return '';
  const date = new Date(value);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${fileDate(date)} ${time}`;
};

/** Whole years from a `YYYY-MM-DD` birth date to a `YYYY-MM-DD` day. */
export function ageOn(
  dob: string | null | undefined,
  today: string,
): number | null {
  if (!dob) return null;
  const age =
    Number(today.slice(0, 4)) -
    Number(dob.slice(0, 4)) -
    (today.slice(5) < dob.slice(5) ? 1 : 0);
  return age >= 0 ? age : null;
}

/** Today in Vietnam, `YYYY-MM-DD`. */
const vietnamToday = (now: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    now,
  );

/**
 * One policy as a row of the client file, in the order of `CONTRACT_FILE_HEADERS`. "Tuổi" is worked
 * out from the birth date on the day of the file; a blank field stays blank.
 */
export function contractFileRow(
  row: ContractRow,
  index: number,
  now = new Date(),
): unknown[] {
  const holder = row.holder;
  return [
    index + 1,
    row.policyNo,
    holder?.successCode ?? '',
    row.holderName ?? '',
    holder?.province ?? '',
    row.insuredName ?? '',
    row.status ?? '',
    day(row.effectiveDate),
    day(row.maturityDate),
    row.splitPercent === null ? '' : `${row.splitPercent}%`,
    row.premiumFrequency ?? '',
    row.plannedPremiumVnd,
    row.basePremiumVnd,
    row.unpaidPremiumVnd,
    row.aplDebtVnd,
    yesNo(row.hasBeneficiary),
    holder?.tier ?? '',
    ageOn(holder?.dob, vietnamToday(now)),
    day(holder?.dob ?? null),
    holder?.phone ?? '',
    holder?.maritalStatus ?? '',
    yesNo(holder?.usesDconnect ?? null),
    yesNo(holder?.ekycRegistered ?? null, 'Chưa'),
    moment(holder?.ekycRegisteredAt ?? null),
  ];
}

/** The columns written as dates or numbers; every other one is text, so codes keep their zeros. */
const DATE_COLUMNS = new Set(['Ngày hiệu lực', 'Ngày đáo hạn', 'Ngày sinh']);
const MONEY_COLUMNS = new Set([
  'STT',
  'Phí dự tính định kỳ',
  'Phí định kỳ/cơ bản định kỳ',
  'Phí cơ bản các kỳ trước chưa đóng',
  'Nợ APL(Vay đóng phí + Lãi)',
  'Tuổi',
]);
/** The policy owner's and the main insured's names. */
const WIDE_COLUMNS = new Set(['Bên mua BH', 'Người được BH chính']);

/**
 * The client file as the insurer writes it: the title merged over A1:K1, the report date, the FC
 * and the number of policies, a blank row, the headers on row 6, a policy per row from row 7.
 */
export async function contractWorkbook(
  head: ContractFileHead,
  rows: readonly unknown[][],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Sheet1', {
    views: [{ state: 'frozen', ySplit: CONTRACT_HEADER_ROW }],
  });
  CONTRACT_FILE_HEADERS.forEach((name, index) => {
    const column = sheet.getColumn(index + 1);
    column.width = WIDE_COLUMNS.has(name) ? 32 : 16;
    column.numFmt = DATE_COLUMNS.has(name)
      ? DATE_FORMAT
      : MONEY_COLUMNS.has(name)
        ? MONEY_FORMAT
        : TEXT_FORMAT;
  });
  sheet.getCell('A1').value = CONTRACT_FILE_TITLE;
  sheet.getCell('A1').font = { bold: true, size: 14 };
  sheet.mergeCells('A1:K1');
  sheet.getCell('A2').value = `Ngày báo cáo: ${fileDate(head.reportDate)}`;
  sheet.getCell('A3').value = head.agent
    ? `FC: ${head.agent.code}${head.agent.name ? ` - ${head.agent.name}` : ''}`
    : 'FC: Tất cả';
  sheet.getCell('A4').value = `Tổng số sản phẩm: ${rows.length}`;
  const header = sheet.getRow(CONTRACT_HEADER_ROW);
  header.values = [...CONTRACT_FILE_HEADERS];
  header.font = { bold: true };
  header.alignment = { vertical: 'middle', wrapText: true };
  rows.forEach((row, index) => {
    sheet.getRow(CONTRACT_HEADER_ROW + 1 + index).values =
      row as ExcelJS.CellValue[];
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
