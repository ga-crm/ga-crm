import { handoverId } from '../../clients/clients.api.js';
import type { WantedHandover } from '../../clients/clients.api.js';
import { linkedColumn } from '../google-sheet-reading/google-sheet-parts.rules.js';
import {
  cellLink,
  columnLetters,
} from '../google-sheet-reading/google-sheet-rows.rules.js';
import type {
  GoogleSheetLink,
  SheetProblem,
  ShownLink,
} from './google-sheet.types.js';

/** CLAUDE.md rule 3: a row of the sheet may show a customer's phone to whoever picks the header. */
export const maskDigits = (text: string): string =>
  text.replace(/\d(?:[\s.()-]?\d){7,}/g, '**********');

/** The rows the page lists by number; the rest are counted. */
const KEPT_SHOWN = 20;

export const linkView = (link: ShownLink) => ({
  kind: link.kind,
  link: `https://docs.google.com/spreadsheets/d/${link.spreadsheetId}/edit#gid=${link.tabId}`,
  title: link.title,
  tabId: link.tabId,
  tabName: link.tabName,
  headerRow: link.headerRow,
  columns: link.columns,
  agents: link.agents,
  enabled: link.enabled,
  ownerName: link.ownerName,
  running: link.running,
  status: link.status,
  errorCode: link.errorCode,
  errorDetail: link.errorDetail,
  problemSince: link.problemSince,
  importId: link.openImportId ?? link.writtenImportId,
  lastRunAt: link.lastRunAt,
  lastSuccessAt: link.lastSuccessAt,
  keptTotal: link.keptRows.length,
  keptRows: link.keptRows.slice(0, KEPT_SHOWN).map(({ row }) => ({
    row,
    url: cellLink(link.spreadsheetId, link.tabId, `${row}:${row}`),
  })),
});

/** What a whole row is about: its problem is shown on the cell of its key. */
const KEYS: Readonly<Record<string, string>> = {
  '02_Clients': 'clientCode',
  '03_Policies': 'policyNo',
};
const UNKNOWN_AGENT = new Set(['invalid_key_agent', 'agent_not_found']);
/** Listed on their own, for the GA director to confirm. */
export const HANDOVERS = [
  'policy_agent_differs',
  'policy_agent_left',
  'client_agent_differs',
];

type OnSheet = Pick<
  GoogleSheetLink,
  'kind' | 'spreadsheetId' | 'tabId' | 'columns'
>;
type SheetFields = { fields: string[]; present: number[] };

/** Where a problem is: its column as linked, and its cell. */
function placeOf(
  link: OnSheet,
  sheet: SheetFields | undefined,
  item: Pick<SheetProblem, 'sheet' | 'row' | 'column'>,
) {
  const column = item.column
    ? linkedColumn(link.kind, item.sheet, item.column)
    : undefined;
  const key = link.kind === 'LEADS' ? 'phone' : KEYS[item.sheet];
  // A column the sheet does not have (a share nobody wrote) points to the row's key
  const at = [column?.target, key]
    .map((field) => (field ? (sheet?.fields.indexOf(field) ?? -1) : -1))
    .find((index) => index >= 0);
  const cell = `${columnLetters(at === undefined ? 0 : sheet!.present[at])}${item.row}`;
  return {
    field: column?.field,
    cell,
    url: cellLink(link.spreadsheetId, link.tabId, cell),
  };
}

/** One wrong cell: its address in Google Sheets, and a link that opens the sheet on it. */
export function problemOnSheet(
  link: OnSheet,
  sheet: SheetFields | undefined,
  item: SheetProblem,
  messageVi: string,
) {
  const { field, cell, url } = placeOf(link, sheet, item);
  // As the person's own sheet names it
  const header =
    link.columns.find((column) => column.field === field)?.header ??
    item.column;
  return {
    row: item.row,
    cell,
    column: header?.replace(/\s+/g, ' ') ?? null,
    message:
      UNKNOWN_AGENT.has(item.code)
        ? 'Không nhận ra tư vấn viên này. Hãy sửa tên trong sheet, hoặc mở "Sửa liên kết" để ghép tên với tư vấn viên.'
        : messageVi,
    severity: item.severity,
    url,
  };
}

/** A policy or client the sheet gives to someone else, with names in place of codes. */
export function handoverOnSheet(
  link: OnSheet,
  sheets: ReadonlyMap<string, SheetFields>,
  item: WantedHandover,
  nameOf: (agentCode: string) => string,
) {
  const { cell, url } = placeOf(link, sheets.get('03_Policies'), {
    sheet: '03_Policies',
    row: item.row,
    column: item.column,
  });
  return {
    id: handoverId(item),
    kind: item.kind,
    policyNo: item.kind === 'POLICY' ? item.key : null,
    clientCode: item.clientCode,
    clientName: item.clientName,
    from: item.from.map(nameOf),
    to: item.to.map(nameOf),
    cell,
    url,
  };
}
