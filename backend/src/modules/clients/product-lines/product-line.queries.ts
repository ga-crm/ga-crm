import type { EntityManager } from 'typeorm';
import { normalizeName } from '../../../common/normalize.js';
import { escapeLike } from '../../../common/pagination.js';
import type { Scope } from '../../../common/rbac.js';
import {
  and,
  or,
  positional,
  raw,
  sql,
} from '../../../core/persistence/fragment.js';
import type { Sql } from '../../../core/persistence/fragment.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { policiesSeen } from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';
import type { ListProductLinesQueryDto } from './product-line.dto.js';

/** Each product line (`l`) of the GA's policies (`p`), with its place in the policy's list (`n`). */
const LINES = raw(
  `policies p CROSS JOIN LATERAL jsonb_array_elements(p.products) WITH ORDINALITY AS x(l, n)`,
);
/** COV-1: the policy and the product are both in force; a line with no status follows its policy. */
const ACTIVE = raw(
  `(lower(normalize(btrim(COALESCE(p.status, '')), NFC)) = 'đang hiệu lực'
     AND lower(normalize(btrim(COALESCE(l->>'status', p.status)), NFC)) = 'đang hiệu lực')`,
);

/** The lines this person sees (CUS-8), of one agent's policies when asked. */
const seenLines = (
  scope: Scope,
  reach: Reach,
  query: ListProductLinesQueryDto,
): Sql =>
  and(
    sql`p.tenant_id = ${scope.tenantId}`,
    policiesSeen(reach),
    query.agent
      ? sql`p.current_agent_codes @> ARRAY[${query.agent}]::text[]`
      : null,
  );

/**
 * The names of products and insured people that hold the search. They sit in the policy's JSON as
 * written, with their marks, so they are compared here as the rest of the app compares names (DATA-5).
 */
async function namesHolding(
  db: EntityManager,
  seen: Sql,
  text: string,
): Promise<string[]> {
  const wanted = normalizeName(text);
  if (!wanted) return [];
  const rows = await rowsOf<{ name: string }>(
    db,
    ...positional(sql`SELECT DISTINCT v.name FROM ${LINES}
      CROSS JOIN LATERAL (VALUES (l->>'productName'), (l->>'insuredName')) AS v(name)
      WHERE ${seen} AND v.name IS NOT NULL`),
  );
  return rows
    .map((row) => row.name)
    .filter((name) => normalizeName(name).includes(wanted));
}

async function searchWhere(
  db: EntityManager,
  seen: Sql,
  q: string | undefined,
): Promise<Sql | null> {
  if (!q?.trim()) return null;
  const digits = q.replace(/\D/g, '');
  const name = `%${escapeLike(normalizeName(q))}%`;
  const names = await namesHolding(db, seen, q);
  return or(
    sql`p.holder_name_norm LIKE ${name}`,
    sql`p.insured_name_norm LIKE ${name}`,
    names.length > 0 &&
      sql`(l->>'productName' = ANY(${names}::text[]) OR l->>'insuredName' = ANY(${names}::text[]))`,
    digits.length >= 3 && sql`p.policy_no LIKE ${`${digits}%`}`,
    digits.length >= 3 &&
      sql`EXISTS (SELECT 1 FROM clients h WHERE h.tenant_id = p.tenant_id
            AND h.id = p.holder_client_id AND h.success_code LIKE ${`${digits}%`})`,
  );
}

export interface ProductLinePage {
  /** Each policy of the page, with the places of its matching lines in its list (from 1). */
  policies: { id: string; places: number[] }[];
  total: number;
  lines: number;
  activeLines: number;
  /** "Loại sản phẩm" of the lines this person sees, before the filters, with how many. */
  types: { type: string; count: number }[];
}

/** One page of policies with matching product lines, by holder and policy number. */
export async function productLinePage(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  query: ListProductLinesQueryDto,
): Promise<ProductLinePage> {
  const seen = seenLines(scope, reach, query);
  const where = and(
    seen,
    await searchWhere(db, seen, query.q),
    query.type ? sql`l->>'productType' = ${query.type}` : null,
    query.state === 'active' ? ACTIVE : null,
    query.state === 'ended' ? sql`NOT ${ACTIVE}` : null,
  );
  const policies = await rowsOf<{ id: string; places: number[] }>(
    db,
    ...positional(sql`SELECT p.id, array_agg(n::int ORDER BY n) AS places
      FROM ${LINES} WHERE ${where}
      GROUP BY p.id, p.holder_name_norm, p.policy_no
      ORDER BY p.holder_name_norm NULLS LAST, p.policy_no
      OFFSET ${(query.page - 1) * query.pageSize} LIMIT ${query.pageSize}`),
  );
  const [counts] = await rowsOf<{
    total: number;
    lines: number;
    active: number;
  }>(
    db,
    ...positional(sql`SELECT COUNT(DISTINCT p.id)::int AS total, COUNT(*)::int AS lines,
        COUNT(*) FILTER (WHERE ${ACTIVE})::int AS active
      FROM ${LINES} WHERE ${where}`),
  );
  const types = await rowsOf<{ type: string; count: number }>(
    db,
    ...positional(sql`SELECT l->>'productType' AS type, COUNT(*)::int AS count
      FROM ${LINES} WHERE ${seen} AND l->>'productType' IS NOT NULL
      GROUP BY 1 ORDER BY 2 DESC, 1`),
  );
  return {
    policies,
    total: counts?.total ?? 0,
    lines: counts?.lines ?? 0,
    activeLines: counts?.active ?? 0,
    types,
  };
}

export interface ProductUsage {
  productCode: string;
  /** Policy holders with this product in force (COV-1). */
  clients: number;
  activeLines: number;
}

/** The products in force on the policies this person sees (CUS-8), by catalogue code. */
export function productUsage(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
): Promise<ProductUsage[]> {
  return rowsOf<ProductUsage>(
    db,
    ...positional(sql`SELECT l->>'productCode' AS "productCode",
        COUNT(DISTINCT p.holder_client_id)::int AS clients, COUNT(*)::int AS "activeLines"
      FROM ${LINES}
      WHERE ${and(sql`p.tenant_id = ${scope.tenantId}`, policiesSeen(reach))}
        AND ${ACTIVE} AND l->>'productCode' IS NOT NULL
      GROUP BY 1 ORDER BY 1`),
  );
}
