import { LEADS_SHEET } from '../templates/lead-sheet.data.js';
import type { TemplateColumn } from '../templates/sheet-template.types.js';
import {
  CLIENTS_SHEET,
  POLICIES_SHEET,
} from '../templates/success-sheets.data.js';
import type { SheetKind } from '../google-sheet/google-sheet.types.js';

export type SheetColumn = Pick<
  TemplateColumn,
  'field' | 'header' | 'aliases' | 'type' | 'requiredColumn'
>;

/** Further names the insurer's client file gives its columns (`contractFile.ts` in the browser). */
const ALSO: Readonly<Record<string, readonly string[]>> = {
  policyNo: ['Mã hợp đồng', 'Số hợp đồng'],
  clientCode: ['Mã KH', 'Mã KH BMBH'],
  name: ['Tên khách hàng', 'Bên mua bảo hiểm'],
  insuredName: ['Người được BH chính', 'Người được bảo hiểm chính'],
  careInfo: ['Lịch sử chăm sóc'],
};
/** Said by another column of the row: its owner twice, their agent, their birth date. */
const LEFT_OUT = new Set([
  'holderClientCode',
  'holderName',
  'agentCode',
  'birthDayMonth',
]);

const rest = (columns: readonly TemplateColumn[]): SheetColumn[] =>
  columns
    .filter((column) => !LEFT_OUT.has(column.field))
    .map((column) => ({
      ...column,
      aliases: [...(column.aliases ?? []), ...(ALSO[column.field] ?? [])],
    }));
const [clientCode, clientName, ...clientDetails] = rest(CLIENTS_SHEET.columns);
const [policyNo, ...policyDetails] = rest(POLICIES_SHEET.columns);

/**
 * Decided 24/12/2026 (owner): a policy per row with its owner's details beside it, as the insurer's
 * file, and the agent it belongs to.
 */
const CLIENT_COLUMNS: readonly SheetColumn[] = [
  {
    field: 'agentValue',
    header: 'Tư vấn viên',
    type: 'text',
    requiredColumn: true,
    aliases: ['Tên FC', 'FC', 'TVV', 'Tên TVV', 'Đại lý', 'Mã đại lý'],
  },
  policyNo,
  clientCode,
  clientName,
  ...policyDetails,
  ...clientDetails,
];

export const SHEET_COLUMNS: Readonly<
  Record<SheetKind, readonly SheetColumn[]>
> = { LEADS: LEADS_SHEET.columns, CLIENTS: CLIENT_COLUMNS };

/** A row with none of these is not a record yet: a prefilled date, a total under the table. */
export const RECORD_FIELDS: Readonly<Record<SheetKind, readonly string[]>> = {
  LEADS: ['fullName', 'phone'],
  CLIENTS: ['policyNo', 'clientCode'],
};

/** What a row of the client sheet gives each sheet of a client import, by the names used there. */
export const CLIENT_PARTS = [
  {
    template: CLIENTS_SHEET,
    fields: new Map(
      [clientCode, clientName, ...clientDetails].map(({ field }) => [
        field,
        field,
      ]),
    ),
  },
  {
    template: POLICIES_SHEET,
    fields: new Map([
      ...[policyNo, ...policyDetails].map(
        ({ field }) => [field, field] as const,
      ),
      ['clientCode', 'holderClientCode'] as const,
      ['name', 'holderName'] as const,
      ['agentValue', 'agentCode'] as const,
    ]),
  },
] as const;
