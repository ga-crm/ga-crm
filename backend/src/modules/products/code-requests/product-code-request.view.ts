import type { RequestRow } from './product-code-requests.types.js';

/** Decided 09/12/2026: a request as the "Mã sản phẩm chờ duyệt" page shows it. */
export const requestView = (row: RequestRow) => ({
  id: row.id,
  productCode: row.product_code,
  requestType: row.request_type,
  // As the file wrote them
  productName: row.product_name,
  productType: row.product_type,
  productRole: row.product_role,
  baseCode: row.base_code,
  baseName: row.base_name,
  // As the shared catalogue has them (DIFFERENT)
  catalogueName: row.catalogue_name,
  catalogueType: row.catalogue_type,
  catalogueRole: row.catalogue_role,
  policyCount: row.policy_count,
  firstFileName: row.first_file_name,
  firstSeenAt: row.first_seen_at,
  lastSeenAt: row.last_seen_at,
  status: row.status,
  mergedInto: row.merged_into,
  decidedAt: row.decided_at,
  decidedByName: row.decided_by_name,
});
