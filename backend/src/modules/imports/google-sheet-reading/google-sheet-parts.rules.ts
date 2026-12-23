import { matchAgent } from '../../leads/leads.api.js';
import { asText, normalizeHeader } from '../parsing/cells.rules.js';
import type { Cell } from '../parsing/cells.rules.js';
import { CLIENT_PARTS, SHEET_COLUMNS } from './google-sheet-columns.data.js';
import type { SheetRow } from './google-sheet-rows.rules.js';
import type {
  LinkedColumn,
  SheetKind,
} from '../google-sheet/google-sheet.types.js';

type KnownAgent = Parameters<typeof matchAgent>[1][number];

/** One sheet of the import a Google Sheet becomes. */
export interface ImportPart {
  name: string;
  /** Each header stands where its column is in the Google Sheet, so a problem names its cell. */
  headers: string[];
  rows: SheetRow[];
}

const headersOf = (
  width: number,
  columns: readonly { index: number; header: string }[],
): string[] => {
  const headers = Array.from({ length: width }, () => '');
  for (const { index, header } of columns) headers[index] = header;
  return headers;
};

/** A lead sheet goes in as it is, its columns named by the mapping (IMP-23). */
export const leadPart = (
  tabName: string,
  width: number,
  columns: readonly LinkedColumn[],
  rows: readonly SheetRow[],
): ImportPart => ({
  name: tabName.slice(0, 100),
  headers: headersOf(width, columns),
  rows: [...rows],
});

/**
 * Decided 24/12/2026: a client sheet goes in as the insurer's file does, a 03_Policies row for each
 * of `rows` and, for each of their clients, a 02_Clients row for every row of `all` that says
 * something else of them. `agentOf` turns the agent cell into a code.
 */
export function clientParts(
  width: number,
  columns: readonly LinkedColumn[],
  rows: readonly SheetRow[],
  all: readonly SheetRow[],
  agentOf: (cell: Cell) => Cell,
): ImportPart[] {
  // A row without its client's code is refused with its policy
  const codes = new Set(
    rows.map((row) => asText(row.cells.clientCode)).filter(Boolean),
  );
  const details = [...CLIENT_PARTS[0].fields.keys()];
  const seen = new Set<string>();
  const ofClients = all.filter((row) => {
    const said = JSON.stringify(details.map((field) => row.cells[field] ?? ''));
    if (!codes.has(asText(row.cells.clientCode)) || seen.has(said))
      return false;
    seen.add(said);
    return true;
  });
  return CLIENT_PARTS.map(({ template, fields }, at) => {
    const mine = columns.flatMap(({ field, index }) => {
      const target = fields.get(field);
      const header = template.columns.find(
        (column) => column.field === target,
      )?.header;
      return target && header ? [{ from: field, target, header, index }] : [];
    });
    return {
      name: template.name,
      headers: headersOf(width, mine),
      rows: (at === 0 ? ofClients : rows).map((row) => ({
        r: row.r,
        cells: Object.fromEntries(
          mine.map(({ from, target }) => [
            target,
            from === 'agentValue' ? agentOf(row.cells[from]) : row.cells[from],
          ]),
        ),
      })),
    };
  });
}

/**
 * IMP-24: the agent a cell clearly names. Google keeps a code typed as a number without its leading
 * zeros (IMP-6), which still fits one agent only.
 */
export function agentNamed(
  value: string,
  agents: readonly KnownAgent[],
): string | null {
  const named = matchAgent(value, agents);
  if (named) return named.agentCode;
  if (!/^\d+$/.test(value)) return null;
  const digits = (code: string) => code.replace(/^0+/, '');
  const same = agents.filter(
    ({ agentCode }) => digits(agentCode) === digits(value),
  );
  return same.length === 1 ? same[0].agentCode : null;
}

/**
 * The column a problem is about, as linked (`field`) and as the import's own sheet calls it
 * (`target`): the import names columns by its templates' headers.
 */
export function linkedColumn(
  kind: SheetKind,
  sheet: string,
  header: string,
): { field: string; target: string } | undefined {
  const named = (column: { header: string; aliases?: readonly string[] }) =>
    [column.header, ...(column.aliases ?? [])].some(
      (name) => normalizeHeader(name) === normalizeHeader(header),
    );
  if (kind === 'LEADS') {
    const field = SHEET_COLUMNS.LEADS.find(named)?.field;
    return field ? { field, target: field } : undefined;
  }
  const part = CLIENT_PARTS.find(({ template }) => template.name === sheet);
  const target = part?.template.columns.find(named)?.field;
  const pair = [...(part?.fields ?? [])].find(([, field]) => field === target);
  return pair && { field: pair[0], target: pair[1] };
}
