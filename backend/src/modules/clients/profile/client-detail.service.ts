import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { ProductsService } from '../../products/products.api.js';
import { ClientAccess } from '../shared/client.access.js';
import {
  peopleSeen,
  policiesNaming,
  visiblePolicies,
} from '../shared/client.queries.js';
import { clientApplications } from './client-profile.queries.js';
import { clientDetailView } from './client.view.js';
import { runsGa } from '../../access/access.api.js';

/** CUS-15, first tab: the client page. Opening a client is audited (CUS-9). */
@Injectable()
export class ClientDetailService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly agents: AgentsService,
    private readonly audit: AuditService,
    private readonly products: ProductsService,
  ) {}

  /**
   * TEN-3: unseen and foreign look missing. `audit: false` leaves out CUS-9's VIEW_CLIENT: the AI
   * assistant records its own AI_READ for what it reads (AI-6), in the same transaction as its
   * answer.
   */
  async detail(
    actor: Actor,
    clientId: string,
    options: { audit?: boolean } = {},
  ) {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const { reach, client } = await this.access.seenClient(
        actor,
        scope,
        clientId,
        db,
      );

      const policies = await visiblePolicies(
        db,
        scope,
        reach,
        policiesNaming([clientId]),
      );
      const applications = await clientApplications(db, scope, reach, clientId);

      const agentCodes = new Set<string>(client.ownerAgentCodes);
      for (const policy of policies)
        for (const agent of policy.agents) agentCodes.add(agent.agentCode);
      for (const application of applications)
        agentCodes.add(application.agentCode);
      const peopleIds = new Set<string>();
      for (const policy of policies) {
        for (const link of policy.clients) peopleIds.add(link.clientId);
        for (const product of policy.products)
          if (product.insuredClientId) peopleIds.add(product.insuredClientId);
      }
      const agentNames = await this.agents.namesByCode(
        scope,
        [...agentCodes],
        db,
      );
      // TENANT-5: the catalogue names the products and decides their benefit group (COV-3)
      const catalogue = await this.products.byCode(db, [
        ...policies.flatMap((policy) =>
          policy.products.flatMap((product) => product.productCode ?? []),
        ),
        ...applications.flatMap((item) => item.productCode ?? []),
      ]);
      // The people on these policies, and whether the viewer may open each one (CUS-5)
      const people = await peopleSeen(db, scope, reach, [...peopleIds]);
      const personById = new Map(people.map((person) => [person.id, person]));
      const clientNames = Object.fromEntries(
        people.map((person) => [person.id, person.name]),
      );

      if (options.audit !== false)
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.ViewClient,
            entity: 'client',
            entityId: client.id,
          },
          db,
        );

      // CUS-6: owners, the director and (since 04/12/2026) Admin may change the client
      const canEdit =
        runsGa(actor) ||
        (!!actor.agentCode && client.ownerAgentCodes.includes(actor.agentCode));
      return clientDetailView({
        client,
        clientId,
        contact: this.access.contactOf(actor, client, reach),
        policies,
        applications,
        agentNames,
        catalogue,
        personById,
        clientNames,
        canEdit,
        now: new Date(),
      });
    });
  }
}
