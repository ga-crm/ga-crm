import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor } from '../../../common/rbac.js';
import { hasClientBook } from '../../access/access.api.js';
import { AgentsService } from '../../agents/agents.api.js';
import { clientSearch } from '../list/client-list.queries.js';
import { ClientAccess } from '../shared/client.access.js';
import type { Client } from '../shared/client.entities.js';
import { isActiveStatus } from '../shared/client-links.rules.js';
import { policiesNaming, visiblePolicies } from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';
import { clientsWithIds, taggableClients } from './client-tag.queries.js';

/**
 * Decided 22/12/2026 (owner): a client tagged in a chat message. What each person finds and reads
 * follows the client list: the clients they see (CUS-5), a phone only where they see it (PDP-3).
 */
@Injectable()
export class ClientTagService {
  constructor(
    private readonly access: ClientAccess,
    private readonly agents: AgentsService,
  ) {}

  /** Clients by name or policy number, or by phone for whoever sees that phone. */
  async search(actor: Actor, q: string, limit: number, db: EntityManager) {
    if (!hasClientBook(actor)) return [];
    const scope = this.access.scopeOf(actor);
    const reach = await this.access.reach(actor, db);
    return this.cards(
      actor,
      reach,
      await taggableClients(db, scope, reach, clientSearch(reach, q), limit),
      db,
    );
  }

  /** The cards of these clients; one this person does not see is left out (TEN-3). */
  async byIds(actor: Actor, ids: readonly string[], db: EntityManager) {
    if (ids.length === 0 || !hasClientBook(actor)) return [];
    const scope = this.access.scopeOf(actor);
    const reach = await this.access.reach(actor, db);
    return this.cards(
      actor,
      reach,
      await taggableClients(db, scope, reach, clientsWithIds(ids), ids.length),
      db,
    );
  }

  private async cards(
    actor: Actor,
    reach: Reach,
    clients: Client[],
    db: EntityManager,
  ) {
    if (clients.length === 0) return [];
    const scope = this.access.scopeOf(actor);
    // CUS-8: only the policies this person sees are counted
    const policies = await visiblePolicies(
      db,
      scope,
      reach,
      policiesNaming(clients.map((client) => client.id)),
    );
    const names = await this.agents.namesByCode(
      scope,
      [...new Set(clients.flatMap((client) => client.ownerAgentCodes))],
      db,
    );
    return clients.map((client) => ({
      kind: 'CLIENT' as const,
      id: client.id,
      name: client.name,
      phone: this.access.phoneOf(actor, client, reach),
      phoneShown: this.access.seesContact(actor, client, reach),
      agents: client.ownerAgentCodes.map((code) => names.get(code) ?? code),
      tier: client.tier,
      activePolicies: policies.filter(
        (policy) =>
          isActiveStatus(policy.status) &&
          policy.clients.some(
            (link) => link.clientId === client.id && !link.endedAt,
          ),
      ).length,
    }));
  }
}
