import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { linkedLeadAgents } from '../../leads/leads.api.js';
import { deriveLinks } from './client-links.rules.js';
import {
  applicationLinks,
  clientLinks,
  policyLinks,
  saveAgentLinks,
  saveClientLinks,
} from './client-links.queries.js';

/**
 * CUS-4: who sees and owns a client follows its policies, applications and linked leads. Every
 * change to those (by hand, by assignment, by a Success import, by a lead link) calls here in its
 * own transaction.
 */
@Injectable()
export class ClientLinksService {
  /**
   * Decided 24/12/2026 (owner): agents who gave up a policy of these clients stop seeing them, unless
   * they still have another policy of theirs. Their stored links go (a client file they uploaded, an
   * assignment by hand); those of applications and leads follow the data. Before `recomputeLinks`.
   */
  async release(
    scope: Scope,
    released: readonly { clientId: string; agentCodes: readonly string[] }[],
    db: EntityManager,
  ): Promise<void> {
    if (released.length === 0) return;
    const gone = new Map<string, Set<string>>();
    for (const { clientId, agentCodes } of released)
      gone.set(
        clientId,
        new Set([...(gone.get(clientId) ?? []), ...agentCodes]),
      );
    const policies = await policyLinks(db, scope, [...gone.keys()]);
    for (const client of await clientLinks(db, scope, [...gone.keys()])) {
      const still = new Set(
        policies
          .filter((policy) =>
            policy.clients.some(
              (link) => link.clientId === client.id && !link.endedAt,
            ),
          )
          .flatMap((policy) => policy.currentAgentCodes),
      );
      const links = client.agentLinks ?? [];
      const kept = links.filter(
        ({ agentCode }) =>
          still.has(agentCode) || !gone.get(client.id)!.has(agentCode),
      );
      if (kept.length < links.length)
        await saveAgentLinks(db, client.id, kept);
    }
  }

  /** CUS-4: links from policies, applications and linked leads follow the data; stored links stay. */
  async recomputeLinks(
    scope: Scope,
    clientIds: readonly string[],
    now: Date,
    db: EntityManager,
  ): Promise<void> {
    const ids = [...new Set(clientIds)];
    if (ids.length === 0) return;
    const clients = await clientLinks(db, scope, ids);
    const policies = await policyLinks(db, scope, ids);
    const applications = await applicationLinks(db, scope, ids);
    // LEAD-32: the assignee of a linked lead sees and owns the client
    const leads = await linkedLeadAgents(db, scope, ids);
    for (const client of clients) {
      const derived = deriveLinks({
        clientId: client.id,
        stored: client.agentLinks ?? [],
        policies: policies.filter((policy) =>
          policy.clients.some((link) => link.clientId === client.id),
        ),
        applications: applications.filter(
          (item) => item.clientId === client.id,
        ),
        leads: leads
          .filter((lead) => lead.client_id === client.id)
          .map((lead) => ({ assignedAgentCode: lead.assigned_agent_code })),
        now,
      });
      await saveClientLinks(db, client.id, derived);
    }
  }
}
