import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { hasClientBook, runsGa, seesPhoneOf } from '../../access/access.api.js';
import { AgentsService } from '../../agents/agents.api.js';
import { maskPhone } from '../../leads/leads.api.js';
import type { ClientPrivateField } from './client.constants.js';
import type { Client } from './client.entities.js';
import { countSeenClient, seenClient } from './client.queries.js';
import type { Reach } from './client.queries.js';

/**
 * Who sees a client (CUS-5), who sees its phone (decided 27/11/2026), who may change it (CUS-6)
 * and whose client a hand entry becomes (MAN-3, POL-2). Every capability of the module asks here
 * before it reads or changes a client.
 */
@Injectable()
export class ClientAccess {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly agents: AgentsService,
  ) {}

  scopeOf(actor: Actor): Scope {
    if (!actor.tenantId) throw forbidden();
    return { tenantId: actor.tenantId };
  }

  /**
   * CUS-5, changed 27/11/2026: the GA director and Admin see every client (Admin without the
   * contact data, `contactOf`; the GA director with it since 09/12/2026); everyone else sees only the clients they look after: a line manager no
   * longer sees the clients of their line. Someone with no agent code and neither role has no book.
   */
  // eslint-disable-next-line @typescript-eslint/require-await
  async reach(actor: Actor, _db?: EntityManager): Promise<Reach> {
    this.scopeOf(actor);
    if (actor.roles.includes(Role.GAD) || actor.roles.includes(Role.Admin))
      return { all: true, codes: [] };
    if (!actor.agentCode) throw forbidden();
    return { all: false, codes: [actor.agentCode] };
  }

  /** PDP-3, changed 03/12/2026: a client's phone is only for whoever looks after them and, since 09/12/2026, the GA director. */
  phoneOf(
    actor: Actor,
    client: { phone: string | null; ownerAgentCodes: readonly string[] },
  ): string | null {
    if (!client.phone) return client.phone;
    return seesPhoneOf(actor, client.ownerAgentCodes)
      ? client.phone
      : maskPhone(client.phone);
  }

  /**
   * PDP-3, changed 03/12/2026: the client's contact data as this person may see it. Decided
   * 06/12/2026: the care note is masked the same way. 09/12/2026: the GA director sees it all.
   */
  contactOf(
    actor: Actor,
    client: Pick<Client, ClientPrivateField | 'ownerAgentCodes'>,
  ): Pick<Client, ClientPrivateField> {
    const sees = seesPhoneOf(actor, client.ownerAgentCodes);
    const shown = (value: string | null) =>
      value && !sees ? maskPhone(value) : value;
    return {
      phone: shown(client.phone),
      email: shown(client.email),
      homePhone: shown(client.homePhone),
      address: shown(client.address),
      careInfo: shown(client.careInfo),
    };
  }

  /** CMT-5: whether someone (the actor or a user being mentioned) sees this client (CUS-5). */
  async visibleTo(
    actor: Actor,
    clientId: string,
    db?: EntityManager,
  ): Promise<boolean> {
    if (!actor.tenantId || !hasClientBook(actor)) return false;
    const scope = this.scopeOf(actor);
    return this.tenantDb.run(
      scope,
      async (tx) => {
        const reach = await this.reach(actor, tx);
        return (await countSeenClient(tx, scope, reach, clientId)) > 0;
      },
      db,
    );
  }

  /** CUS-5: the client if this person sees it. TEN-3: unseen and foreign look missing. */
  async seenClient(
    actor: Actor,
    scope: Scope,
    clientId: string,
    db: EntityManager,
  ): Promise<{ reach: Reach; client: Client }> {
    const reach = await this.reach(actor, db);
    const client = await seenClient(db, scope, reach, clientId);
    if (!client) throw notFound();
    return { reach, client };
  }

  /** CUS-6: the director owns every client (since 04/12/2026 Admin too); an agent, the clients they own. */
  mayEdit(actor: Actor, client: Client): boolean {
    return (
      runsGa(actor) ||
      (!!actor.agentCode && client.ownerAgentCodes.includes(actor.agentCode))
    );
  }

  /** CUS-6: owners and GA_HEAD change a client; a line manager only reads (client_not_yours). */
  async ownedClient(
    actor: Actor,
    clientId: string,
    outer?: EntityManager,
  ): Promise<Client> {
    const scope = this.scopeOf(actor);
    return this.tenantDb.run(
      scope,
      async (db) => {
        const reach = await this.reach(actor, db);
        const client = await seenClient(db, scope, reach, clientId);
        if (!client) throw notFound();
        if (!this.mayEdit(actor, client))
          throw new ApiException(
            HttpStatus.FORBIDDEN,
            ErrorCode.ClientNotYours,
          );
        return client;
      },
      outer,
    );
  }

  /**
   * MAN-3 + POL-2: whose client or policy it becomes. Changed 27/11/2026: only the GA director
   * picks any agent of the GA; everyone else adds for themselves (giving a client to someone else is
   * an assignment, which the director approves).
   */
  async resolveAgent(
    actor: Actor,
    chosen: string | undefined,
    fallback: string | undefined,
    db: EntityManager,
  ): Promise<string> {
    const scope = this.scopeOf(actor);
    // On a policy already there, its serving agent comes before the person adding (27/11/2026:
    // the director has a code of their own now)
    const agentCode = chosen ?? fallback ?? actor.agentCode;
    if (!agentCode)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.AgentRequired);
    const allowed =
      runsGa(actor) ||
      agentCode === actor.agentCode ||
      (!chosen && agentCode === fallback);
    const known = await this.agents.onTree(scope, [agentCode], db);
    if (!allowed || !known.has(agentCode))
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.AgentNotFound);
    return agentCode;
  }
}
