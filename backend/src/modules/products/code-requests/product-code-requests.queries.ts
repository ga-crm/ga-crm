import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import type {
  ProductCodeRequest,
  RequestStatus,
} from '../shared/product-code-request.entities.js';
import type { RequestDraft } from './product-code-requests.rules.js';
import type { RequestRow } from './product-code-requests.types.js';

/**
 * Decided 09/12/2026: writes the queue from one import, in its transaction. A request already
 * decided stays decided; one still waiting takes the file's latest name, kind and count. Returns
 * how many requests of the import are waiting.
 */
export async function upsertRequests(
  db: EntityManager,
  scope: Scope,
  drafts: readonly RequestDraft[],
  source: { importId: string; fileName: string },
  now: Date,
): Promise<number> {
  const rows = await rowsOf<{ id: string }>(
    db,
    `INSERT INTO product_code_requests AS r
       (tenant_id, product_code, request_type, product_name, product_type, product_role,
        base_code, policy_count, first_import_id, first_file_name, first_seen_at, last_seen_at)
     SELECT $1, x.code, x.type, x.name, x.kind, x.role, x.base, x.count, $2, $3, $4, $4
       FROM jsonb_to_recordset($5::jsonb)
         AS x(code text, type text, name text, kind text, role text, base text, count integer)
     ON CONFLICT (tenant_id, product_code, request_type) DO UPDATE SET
       product_name = COALESCE(EXCLUDED.product_name, r.product_name),
       product_type = COALESCE(EXCLUDED.product_type, r.product_type),
       product_role = COALESCE(EXCLUDED.product_role, r.product_role),
       base_code = COALESCE(EXCLUDED.base_code, r.base_code),
       policy_count = EXCLUDED.policy_count,
       last_seen_at = EXCLUDED.last_seen_at
     WHERE r.status = 'PENDING'
     RETURNING r.id`,
    [
      scope.tenantId,
      source.importId,
      source.fileName,
      now,
      JSON.stringify(drafts),
    ],
  );
  return rows.length;
}

/**
 * The GA's requests, newest first. Decided 09/12/2026: a NEW code another GA has since added to
 * the shared catalogue no longer waits here.
 */
export function requestRows(
  db: EntityManager,
  scope: Scope,
  status: RequestStatus,
): Promise<RequestRow[]> {
  return rowsOf<RequestRow>(
    db,
    `SELECT r.id, r.product_code, r.request_type, r.product_name, r.product_type,
            r.product_role, r.base_code, r.policy_count, r.first_file_name, r.first_seen_at,
            r.last_seen_at, r.status, r.merged_into, r.decided_at, u.name AS decided_by_name,
            p.product_name AS catalogue_name, p.product_type AS catalogue_type,
            p.product_role AS catalogue_role, b.product_name AS base_name
       FROM product_code_requests r
       LEFT JOIN products p ON p.product_code = r.product_code
       LEFT JOIN products b ON b.product_code = r.base_code
       LEFT JOIN users u ON u.id = r.decided_by
      WHERE r.tenant_id = $1 AND r.status = $2
        AND NOT ($2 = 'PENDING' AND r.request_type = 'NEW' AND p.product_code IS NOT NULL)
      ORDER BY r.last_seen_at DESC, r.product_code
      LIMIT 500`,
    [scope.tenantId, status],
  );
}

/** One request, locked for the decision. */
export async function lockRequest(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<ProductCodeRequest | undefined> {
  const [row] = await rowsOf<ProductCodeRequest>(
    db,
    `SELECT id, product_code AS "productCode", request_type AS "requestType",
            product_name AS "productName", product_type AS "productType",
            product_role AS "productRole", base_code AS "baseCode", status
       FROM product_code_requests
      WHERE tenant_id = $1 AND id = $2
      FOR UPDATE`,
    [scope.tenantId, id],
  );
  return row;
}

export async function decideRequest(
  db: EntityManager,
  scope: Scope,
  id: string,
  values: {
    status: RequestStatus;
    mergedInto: string | null;
    by: string;
    at: Date;
  },
): Promise<void> {
  await db.query(
    `UPDATE product_code_requests
        SET status = $3, merged_into = $4, decided_by = $5, decided_at = $6
      WHERE tenant_id = $1 AND id = $2`,
    [
      scope.tenantId,
      id,
      values.status,
      values.mergedInto,
      values.by,
      values.at,
    ],
  );
}
