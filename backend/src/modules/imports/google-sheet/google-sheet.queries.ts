import type { EntityManager } from 'typeorm';
import type { Handover } from '../../clients/clients.api.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { IMPORT_KINDS } from '../google-sheet-reading/google-sheet-layout.rules.js';
import { NOT_A_PROBLEM } from '../google-sheet-reading/google-sheet-rows.rules.js';
import type {
  ClaimedLink,
  GoogleSheetLink,
  RunOutcome,
  SheetKind,
  SheetProblem,
  ShownLink,
} from './google-sheet.types.js';

const COLUMNS = `l.id, l.kind, l.tenant_id AS "tenantId", l.spreadsheet_id AS "spreadsheetId", l.title,
  l.tab_id::float8 AS "tabId", l.tab_name AS "tabName", l.header_row AS "headerRow", l.columns,
  l.agents, l.enabled, l.owner_id AS "ownerId", l.status, l.error_code AS "errorCode",
  l.error_detail AS "errorDetail", l.problem_since AS "problemSince",
  l.open_import_id AS "openImportId", l.written_import_id AS "writtenImportId",
  l.last_run_at AS "lastRunAt", l.last_success_at AS "lastSuccessAt",
  l.kept_rows AS "keptRows", l.handovers`;

export async function findLink(
  db: EntityManager,
  tenantId: string,
  kind: SheetKind,
): Promise<ShownLink | undefined> {
  const [link] = await rowsOf<ShownLink>(
    db,
    `SELECT ${COLUMNS}, u.name AS "ownerName",
            coalesce(l.running_until > now(), false) AS running
       FROM google_sheet_links l
       JOIN users u ON u.tenant_id = l.tenant_id AND u.id = l.owner_id
      WHERE l.tenant_id = $1 AND l.kind = $2`,
    [tenantId, kind],
  );
  return link;
}

/** Takes the link for one run, so the button and the scheduler never read it at once. */
export async function claimLink(
  db: EntityManager,
  tenantId: string,
  kind: SheetKind,
  minutes: number,
): Promise<ClaimedLink | undefined> {
  const [link] = await rowsOf<ClaimedLink>(
    db,
    `UPDATE google_sheet_links l SET running_until = now() + make_interval(mins => $2)
      WHERE l.tenant_id = $1 AND l.kind = $3 AND (l.running_until IS NULL OR l.running_until < now())
      RETURNING ${COLUMNS}, l.row_hashes AS "rowHashes", l.hash_fields AS "hashFields"`,
    [tenantId, minutes, kind],
  );
  return link;
}

/** The sheets that are synced on their own. */
export function enabledLinks(
  db: EntityManager,
): Promise<{ tenantId: string; kind: SheetKind }[]> {
  return rowsOf(
    db,
    `SELECT t.id AS "tenantId", l.kind FROM google_sheet_links l JOIN tenants t ON t.id = l.tenant_id
      WHERE l.enabled AND t.status = 'active' ORDER BY l.last_run_at NULLS FIRST`,
  );
}

type SavedLink = Pick<
  GoogleSheetLink,
  | 'kind'
  | 'spreadsheetId'
  | 'title'
  | 'tabId'
  | 'tabName'
  | 'headerRow'
  | 'columns'
  | 'agents'
  | 'ownerId'
>;

/**
 * One link per GA and kind. Another sheet or tab starts over: every row is checked again, and the
 * sync waits to be switched on for it. The same one keeps the rows taken in, whatever its columns
 * (decided 24/12/2026, owner), so nothing edited in the CRM since is written over.
 */
export async function saveLink(
  db: EntityManager,
  tenantId: string,
  link: SavedLink,
): Promise<void> {
  await db.query(
    `INSERT INTO google_sheet_links AS l
       (tenant_id, spreadsheet_id, title, tab_id, tab_name, header_row, columns, agents, owner_id,
        kind)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)
     ON CONFLICT (tenant_id, kind) DO UPDATE SET
       spreadsheet_id = excluded.spreadsheet_id, title = excluded.title,
       tab_id = excluded.tab_id, tab_name = excluded.tab_name,
       header_row = excluded.header_row, columns = excluded.columns, agents = excluded.agents,
       owner_id = excluded.owner_id, status = 'IDLE', error_code = NULL, error_detail = NULL,
       problem_since = NULL, updated_at = now(),
       enabled = l.enabled AND l.spreadsheet_id = excluded.spreadsheet_id
                           AND l.tab_id = excluded.tab_id,
       row_hashes = CASE WHEN l.spreadsheet_id = excluded.spreadsheet_id
                          AND l.tab_id = excluded.tab_id THEN l.row_hashes ELSE '{}' END,
       kept_rows = CASE WHEN l.spreadsheet_id = excluded.spreadsheet_id
                         AND l.tab_id = excluded.tab_id THEN l.kept_rows ELSE '[]' END,
       handovers = CASE WHEN l.spreadsheet_id = excluded.spreadsheet_id
                         AND l.tab_id = excluded.tab_id THEN l.handovers ELSE '[]' END`,
    [
      tenantId,
      link.spreadsheetId,
      link.title,
      link.tabId,
      link.tabName,
      link.headerRow,
      JSON.stringify(link.columns),
      JSON.stringify(link.agents),
      link.ownerId,
      link.kind,
    ],
  );
}

export async function setLinkEnabled(
  db: EntityManager,
  tenantId: string,
  kind: SheetKind,
  enabled: boolean,
): Promise<void> {
  await db.query(
    `UPDATE google_sheet_links SET enabled = $2, updated_at = now()
      WHERE tenant_id = $1 AND kind = $3`,
    [tenantId, enabled, kind],
  );
}

export async function deleteLink(
  db: EntityManager,
  tenantId: string,
  kind: SheetKind,
): Promise<void> {
  await db.query(
    `DELETE FROM google_sheet_links WHERE tenant_id = $1 AND kind = $2`,
    [tenantId, kind],
  );
}

/**
 * Ends a run. A problem keeps its start for as long as it is of the same kind, so its warning pops
 * up once and not at every round.
 */
export async function finishRun(
  db: EntityManager,
  tenantId: string,
  kind: SheetKind,
  outcome: RunOutcome,
): Promise<void> {
  await db.query(
    `UPDATE google_sheet_links SET
        problem_since = CASE
          WHEN $2 NOT IN ('BLOCKED', 'FAILED') THEN NULL
          WHEN status = $2 AND error_code IS NOT DISTINCT FROM $3
               AND problem_since IS NOT NULL THEN problem_since
          ELSE now() END,
        status = $2, error_code = $3, error_detail = $4, open_import_id = $5,
        written_import_id = coalesce($6::uuid, written_import_id),
        row_hashes = coalesce($7::text[], row_hashes),
        hash_fields = coalesce($9::text[], hash_fields),
        kept_rows = coalesce($10::jsonb, kept_rows),
        handovers = CASE WHEN $6::uuid IS NULL THEN handovers ELSE '[]' END,
        last_run_at = now(),
        last_success_at = CASE WHEN $2 = 'OK' THEN now() ELSE last_success_at END,
        running_until = NULL
      WHERE tenant_id = $1 AND kind = $8`,
    [
      tenantId,
      outcome.status,
      outcome.errorCode,
      outcome.errorDetail,
      outcome.openImportId,
      outcome.writtenImportId ?? null,
      outcome.rowHashes ?? null,
      kind,
      outcome.hashFields ?? null,
      outcome.keptRows ? JSON.stringify(outcome.keptRows) : null,
    ],
  );
}

/** IMP-26: the rows of an import the CRM kept its own data for. */
export async function rowsNotNewer(
  db: EntityManager,
  tenantId: string,
  importId: string,
): Promise<Set<number>> {
  const rows = await rowsOf<{ row: number }>(
    db,
    `SELECT DISTINCT row FROM import_errors
      WHERE tenant_id = $1 AND import_id = $2 AND code = 'lead_not_newer'`,
    [tenantId, importId],
  );
  return new Set(rows.map(({ row }) => row));
}

export async function clearKeptRows(
  db: EntityManager,
  tenantId: string,
  kind: SheetKind,
): Promise<void> {
  await db.query(
    `UPDATE google_sheet_links SET kept_rows = '[]' WHERE tenant_id = $1 AND kind = $2`,
    [tenantId, kind],
  );
}

export async function saveHandovers(
  db: EntityManager,
  tenantId: string,
  kind: SheetKind,
  handovers: readonly Handover[],
): Promise<void> {
  await db.query(
    `UPDATE google_sheet_links SET handovers = $3::jsonb WHERE tenant_id = $1 AND kind = $2`,
    [tenantId, kind, JSON.stringify(handovers)],
  );
}

/** Two GAs linking one spreadsheet at once wait for each other until the end of the transaction. */
export async function lockSpreadsheet(
  db: EntityManager,
  spreadsheetId: string,
): Promise<void> {
  await db.query(
    `SELECT pg_advisory_xact_lock(hashtext('google_sheet:' || $1::text))`,
    [spreadsheetId],
  );
}

/** Whether another GA linked this spreadsheet (platform connection: links of every GA). */
export async function linkedElsewhere(
  db: EntityManager,
  tenantId: string,
  spreadsheetId: string,
): Promise<boolean> {
  const [found] = await rowsOf(
    db,
    `SELECT 1 FROM google_sheet_links WHERE spreadsheet_id = $2 AND tenant_id <> $1 LIMIT 1`,
    [tenantId, spreadsheetId],
  );
  return !!found;
}

/** Lets go of the link without a result (the server failed half way). */
export async function releaseLink(
  db: EntityManager,
  tenantId: string,
  kind: SheetKind,
): Promise<void> {
  await db.query(
    `UPDATE google_sheet_links SET running_until = NULL WHERE tenant_id = $1 AND kind = $2`,
    [tenantId, kind],
  );
}

/** The last check of the sheet that wrote nothing: the next one takes its place. */
export async function dropUnwritten(
  db: EntityManager,
  tenantId: string,
  kind: SheetKind,
): Promise<void> {
  await db.query(
    `DELETE FROM imports WHERE tenant_id = $1 AND source = 'GOOGLE_SHEET'
        AND kind = $2 AND status IN ('PARSING', 'VALIDATED')`,
    [tenantId, IMPORT_KINDS[kind]],
  );
}

/** What keeps an import of the sheet from being written, by row. */
export async function sheetProblems(
  db: EntityManager,
  tenantId: string,
  importId: string,
  limit: number,
  /** Codes listed elsewhere. */
  leftOut: readonly string[] = [],
): Promise<{ items: SheetProblem[]; total: number }> {
  const rows = await rowsOf<SheetProblem & { total: number }>(
    db,
    `SELECT e.sheet, e.row, e.column, e.code, e.record_key AS "recordKey", e.message_vi AS "messageVi",
            e.severity, count(*) OVER ()::int AS total
       FROM import_errors e
      WHERE e.tenant_id = $1 AND e.import_id = $2 AND e.severity IN ('error', 'warning')
        AND e.code <> ALL($3::text[])
        -- A client sheet's code and name go into both of its import's sheets: one cell, one problem
        AND NOT (e.sheet = '02_Clients' AND e.column IN ('Mã Khách Hàng', 'Bên Mua BH')
                 AND NOT e.cross_row
                 AND EXISTS (SELECT 1 FROM import_errors o
                              WHERE o.tenant_id = e.tenant_id AND o.import_id = e.import_id
                                AND o.sheet = '03_Policies' AND o.row = e.row
                                AND o.code = e.code AND o.message_vi = e.message_vi))
      ORDER BY e.row, e.id LIMIT $4`,
    [tenantId, importId, [...NOT_A_PROBLEM, ...leftOut], limit],
  );
  return {
    items: rows.map(({ total: _total, ...item }) => item),
    total: rows[0]?.total ?? 0,
  };
}
