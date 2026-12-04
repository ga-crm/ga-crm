import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { and, sql } from '../../../core/persistence/fragment.js';
import type { Sql } from '../../../core/persistence/fragment.js';
import type { Client } from '../shared/client.entities.js';
import { clientQuery } from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';
import { linkScope } from './lead-link.queries.js';

/*
 * The one statement of clients that reads `leads`, a named read-only exception
 * (docs/kien-truc-backend.md, section 6.3 rule 3; CROSS_READERS in
 * test/architecture/ownership.ts): the NOT EXISTS that leaves out clients already linked to another
 * lead. Asking leads.api.ts for the linked clients first gave the same clients but took 3 to 30
 * times as long (by name or phone: 0.9 ms -> 2.3 ms at best, 19.3 ms when every linked client is
 * fetched), so the check stays in this statement. Nothing else may be added to this file.
 */

/**
 * LEAD-32: up to 50 clients that match, in the lead's scope, not linked to another lead.
 */
export function suggestionCandidates(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  lead: { id: string; assignedAgentCode: string | null },
  match: Sql,
): Promise<Client[]> {
  return clientQuery(
    db,
    scope,
    and(
      linkScope(reach, lead),
      // A client already linked to another lead is not offered
      sql`NOT EXISTS (SELECT 1 FROM leads other
                             WHERE other.tenant_id = c.tenant_id AND other.client_id = c.id
                               AND other.link_status = 'CONFIRMED' AND other.id <> ${lead.id}::uuid)`,
      match,
    ),
  )
    .limit(50)
    .getMany();
}
