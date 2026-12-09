import type { EntityManager } from 'typeorm';
import { positional, raw, sql } from '../../../core/persistence/fragment.js';
import type { Sql } from '../../../core/persistence/fragment.js';
import { rowsOf } from '../../../core/persistence/sql.js';

/** The catalogue's code for the lines that write this type and name. */
export interface ProductLink {
  type: string;
  name: string;
  code: string;
}

const LINES = raw(
  `policies p CROSS JOIN LATERAL jsonb_array_elements(p.products) WITH ORDINALITY AS x(l, n)`,
);
const linksTable = (links: readonly ProductLink[]): Sql =>
  sql`jsonb_to_recordset(${JSON.stringify(links)}::jsonb) AS k(type text, name text, code text)`;
/** A line the link gives another code than it has. */
const CHANGES = raw(
  `(k.type = l->>'productType' AND k.name = l->>'productName' AND k.code IS DISTINCT FROM l->>'productCode')`,
);

/**
 * Every product the insurer's files named on a policy, of every GA, with the code its lines carry.
 * Only those lines have a type: a line entered by hand has the product its author picked.
 */
export function namedProducts(db: EntityManager): Promise<
  { productType: string; productName: string; productCode: string | null }[]
> {
  return rowsOf(
    db,
    ...positional(sql`SELECT DISTINCT l->>'productType' AS "productType",
        l->>'productName' AS "productName", l->>'productCode' AS "productCode"
      FROM ${LINES}
      WHERE l->>'productType' IS NOT NULL AND l->>'productName' IS NOT NULL`),
  );
}

/** Holds the policies to change, so an import running now is not written over. */
export async function lockLinesNamed(
  db: EntityManager,
  links: readonly ProductLink[],
): Promise<void> {
  await rowsOf(
    db,
    ...positional(sql`SELECT p.id FROM policies p
      WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(p.products) l JOIN ${linksTable(links)} ON ${CHANGES})
      ORDER BY p.id FOR UPDATE`),
  );
}

/** Writes the codes; how many lines changed on each policy, with its GA. */
export function linkLines(
  db: EntityManager,
  links: readonly ProductLink[],
): Promise<{ tenantId: string; lines: number }[]> {
  return rowsOf(
    db,
    ...positional(sql`WITH changed AS (
        SELECT p.id, COUNT(k.code)::int AS lines,
          jsonb_agg(CASE WHEN k.code IS NULL THEN l ELSE l || jsonb_build_object('productCode', k.code) END ORDER BY n) AS products
        FROM ${LINES} LEFT JOIN ${linksTable(links)} ON ${CHANGES}
        GROUP BY p.id HAVING COUNT(k.code) > 0
      ), written AS (
        UPDATE policies p SET products = changed.products, updated_at = now()
        FROM changed WHERE p.id = changed.id
        RETURNING p.tenant_id, changed.lines
      )
      SELECT tenant_id AS "tenantId", lines FROM written`),
  );
}
