import type { ParsedClientRow, PlanIssue } from '../../clients/clients.api.js';
import { CLIENTS_SHEET } from '../templates/success-sheets.data.js';

type ClientRow = { rowNo: number; data: ParsedClientRow };

/** Spaces and case aside; a missing accent is a difference somebody has to settle. */
const said = (value: unknown) =>
  String(value).normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Decided 24/12/2026 (owner): a client with several policies has several rows in the Google Sheet.
 * Together they make one client; a detail two rows give differently is an error on the lower one,
 * instead of whichever was edited last winning.
 */
export function oneRowPerClient(rows: readonly ClientRow[]): {
  clients: ClientRow[];
  issues: PlanIssue[];
} {
  const clients = new Map<string, ClientRow>();
  const saidAt = new Map<string, number>();
  const issues: PlanIssue[] = [];
  for (const { rowNo, data } of rows) {
    const { clientCode } = data;
    const client = clients.get(clientCode) ?? {
      rowNo,
      data: { clientCode } as ParsedClientRow,
    };
    clients.set(clientCode, client);
    const known = client.data as unknown as Record<string, unknown>;
    for (const [field, value] of Object.entries(data)) {
      const at = `${clientCode}:${field}`;
      if (known[field] === undefined) {
        known[field] = value;
        saidAt.set(at, rowNo);
      } else if (said(known[field]) !== said(value))
        issues.push({
          row: rowNo,
          column: CLIENTS_SHEET.columns.find((column) => column.field === field)
            ?.header,
          code: 'client_rows_differ',
          key: clientCode,
          severity: 'error',
          value: String(saidAt.get(at)),
        });
    }
  }
  return { clients: [...clients.values()], issues };
}
