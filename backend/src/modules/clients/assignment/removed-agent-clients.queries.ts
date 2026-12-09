import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';

/** The clients an agent looks after, and the policies they serve, for the confirmation. */
export async function removalCounts(
  db: EntityManager,
  tenantId: string,
  code: string,
): Promise<{ clients: number; policies: number }> {
  const [row] = await rowsOf<{ clients: number; policies: number }>(
    db,
    `SELECT (SELECT count(*)::int FROM clients
              WHERE tenant_id = $1 AND owner_agent_codes @> ARRAY[$2]::text[]) AS clients,
            (SELECT count(*)::int FROM policies
              WHERE tenant_id = $1 AND (current_agent_codes @> ARRAY[$2]::text[]
                                         OR servicing_agent_code = $2)) AS policies`,
    [tenantId, code],
  );
  return row ?? { clients: 0, policies: 0 };
}

/** Every client the agent is linked to in any way (CUS-4: `visible_agent_codes` holds all links). */
export async function linkedClientIds(
  db: EntityManager,
  tenantId: string,
  code: string,
): Promise<string[]> {
  const rows = await rowsOf<{ id: string }>(
    db,
    `SELECT id FROM clients
      WHERE tenant_id = $1 AND (visible_agent_codes @> ARRAY[$2]::text[]
                                OR agent_links @> jsonb_build_array(jsonb_build_object('agentCode', $2::text)))
      FOR UPDATE`,
    [tenantId, code],
  );
  return rows.map((row) => row.id);
}

/** ASG-2: the stored links (client sheet, by hand) name the director instead, one link per source. */
export async function moveStoredLinks(
  db: EntityManager,
  tenantId: string,
  from: string,
  to: string,
): Promise<void> {
  await db.query(
    `UPDATE clients c SET agent_links = (
        SELECT coalesce(jsonb_agg(x.link ORDER BY x.o), '[]'::jsonb) FROM (
          SELECT DISTINCT ON (y.link->>'source', y.link->>'agentCode') y.link, y.o FROM (
            SELECT CASE WHEN l->>'agentCode' = $2 THEN jsonb_set(l, '{agentCode}', to_jsonb($3::text))
                        ELSE l END AS link, o
              FROM jsonb_array_elements(c.agent_links) WITH ORDINALITY AS t(l, o)) y
          ORDER BY y.link->>'source', y.link->>'agentCode', y.o) x)
      WHERE c.tenant_id = $1
        AND c.agent_links @> jsonb_build_array(jsonb_build_object('agentCode', $2::text))`,
    [tenantId, from, to],
  );
}

/**
 * CUS-12 + SCOPE-5: the policies the agent is on name the director instead. Where the director is
 * already on a policy the two shares become one.
 */
export async function movePolicies(
  db: EntityManager,
  tenantId: string,
  from: string,
  to: string,
): Promise<string[]> {
  const rows = await rowsOf<{ policy_no: string }>(
    db,
    `UPDATE policies p SET
        agents = (
          SELECT coalesce(jsonb_agg(m.agent ORDER BY m.first), '[]'::jsonb) FROM (
            SELECT min(x.o) AS first,
                   CASE WHEN count(*) = 1 THEN (array_agg(x.e))[1] || jsonb_build_object('agentCode', x.k)
                        ELSE (array_agg(x.e ORDER BY x.o))[1] || jsonb_build_object(
                          'agentCode', x.k,
                          'splitPercent', sum(coalesce((x.e->>'splitPercent')::numeric, 0)),
                          'isServicing', bool_or(coalesce((x.e->>'isServicing')::boolean, false)))
                   END AS agent
              FROM (SELECT e, o, CASE WHEN e->>'agentCode' = $2 THEN $3 ELSE e->>'agentCode' END AS k
                      FROM jsonb_array_elements(p.agents) WITH ORDINALITY AS t(e, o)) x
             GROUP BY x.k) m),
        current_agent_codes = ARRAY(
          SELECT u.c FROM unnest(array_replace(p.current_agent_codes, $2, $3)) WITH ORDINALITY AS u(c, o)
           GROUP BY u.c ORDER BY min(u.o)),
        servicing_agent_code = CASE WHEN p.servicing_agent_code = $2 THEN $3
                                    ELSE p.servicing_agent_code END,
        updated_at = now()
      WHERE p.tenant_id = $1
        AND (p.current_agent_codes @> ARRAY[$2]::text[] OR p.servicing_agent_code = $2
             OR p.agents @> jsonb_build_array(jsonb_build_object('agentCode', $2::text)))
      RETURNING p.policy_no`,
    [tenantId, from, to],
  );
  return rows.map((row) => row.policy_no);
}

/** CUS-13: the agent's applications name the director instead. */
export async function moveApplications(
  db: EntityManager,
  tenantId: string,
  from: string,
  to: string,
): Promise<number> {
  const rows = await rowsOf<{ id: string }>(
    db,
    `UPDATE applications SET agent_code = $3 WHERE tenant_id = $1 AND agent_code = $2 RETURNING id`,
    [tenantId, from, to],
  );
  return rows.length;
}
