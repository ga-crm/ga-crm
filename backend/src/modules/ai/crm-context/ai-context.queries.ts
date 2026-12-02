import type { EntityManager } from 'typeorm';

/** What the assistant may read for one person, as the database will enforce it. */
export interface AiReach {
  leadAll: boolean;
  leadCodes: string[];
  clientAll: boolean;
  clientCodes: string[];
}

/** A Postgres text[] literal of agent codes (digits only, so no quoting is needed). */
const arrayLiteral = (codes: string[]) =>
  `{${codes.filter((code) => /^[0-9A-Za-z_-]+$/.test(code)).join(',')}}`;

/**
 * Slice 7b-5, layer 3: turns the transaction into a read-only one as `crm_ai`, with the asker's
 * tenant, user and reach pinned for row-level security (migration AiReaderRole).
 */
export async function becomeReader(
  db: EntityManager,
  who: { tenantId: string; userId: string },
  reach: AiReach,
): Promise<void> {
  await db.query('SET TRANSACTION READ ONLY');
  await db.query(
    `SELECT set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true),
            set_config('app.ai_lead_all', $3, true), set_config('app.ai_lead_codes', $4, true),
            set_config('app.ai_client_all', $5, true), set_config('app.ai_client_codes', $6, true)`,
    [
      who.tenantId,
      who.userId,
      reach.leadAll ? '1' : '0',
      arrayLiteral(reach.leadCodes),
      reach.clientAll ? '1' : '0',
      arrayLiteral(reach.clientCodes),
    ],
  );
  await db.query(`SET LOCAL statement_timeout = '5s'`);
  await db.query('SET LOCAL ROLE crm_ai');
}

/** The leads among `ids` the policies let `crm_ai` read. */
export function readableLeadIds(
  db: EntityManager,
  ids: string[],
): Promise<{ id: string }[]> {
  return db.query(`SELECT id FROM leads WHERE id = ANY($1::uuid[])`, [
    ids,
  ]) as Promise<{ id: string }[]>;
}

/** The clients among `ids` the policies let `crm_ai` read. */
export function readableClientIds(
  db: EntityManager,
  ids: string[],
): Promise<{ id: string }[]> {
  return db.query(`SELECT id FROM clients WHERE id = ANY($1::uuid[])`, [
    ids,
  ]) as Promise<{ id: string }[]>;
}
