import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { ClientAccess } from '../shared/client.access.js';
import { recordChanges } from '../shared/client.queries.js';
import { policyDeletable } from '../shared/client.rules.js';
import type { Fields } from '../shared/client.rules.js';
import { ClientLinksService } from '../shared/client-links.service.js';
import type { PolicyFieldsDto } from './policy.dto.js';
import {
  deletePolicyRow,
  lockClientPolicy,
  updatePolicyRow,
} from './policy.queries.js';
import { policyChanges, rewriteLinks } from './policy.rules.js';
import { PolicyBuilderService } from './policy-builder.service.js';

/** POL-4 and POL-7: a policy of the client changed by hand, or deleted when entered by mistake. */
@Injectable()
export class PolicyUpdateService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly builder: PolicyBuilderService,
    private readonly links: ClientLinksService,
    private readonly audit: AuditService,
  ) {}

  /**
   * POL-4: the policy fields change and, when sent, the programme lines are replaced as a whole.
   * The policy number and the serving agent never change here (Success decides the agent).
   */
  async updatePolicy(
    actor: Actor,
    clientId: string,
    policyNo: string,
    dto: PolicyFieldsDto,
  ): Promise<void> {
    const scope = this.access.scopeOf(actor);
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      await this.access.ownedClient(actor, clientId, db);
      // POL-4: only a policy of the client on screen
      const policy = await lockClientPolicy(db, scope, clientId, policyNo);
      if (!policy) throw notFound();
      const keepProducts = dto.products === undefined;
      // The holder stays who they are; the client on screen may be the insured or a beneficiary
      const built = await this.builder.buildPolicy(
        actor,
        policy.holderClientId
          ? { id: policy.holderClientId, name: policy.holderName ?? '' }
          : null,
        { ...dto, products: dto.products ?? [] },
        policy.servicingAgentCode ?? policy.currentAgentCodes[0],
        db,
        policy.insuredName
          ? { id: policy.insuredClientId, name: policy.insuredName }
          : null,
        policy.products,
      );
      // POL-4: the PO and LI links are written again, in case the insured person changed
      const clients = rewriteLinks(policy.clients, built.clients, now);
      const next: Fields = { ...built.fields, clients };
      if (!keepProducts) next.products = built.products;
      const changes = policyChanges(
        policyNo,
        policy as unknown as Fields,
        built.fields,
        keepProducts
          ? null
          : { before: policy.products, after: built.products },
      );
      await updatePolicyRow(db, policy.id, { ...next, updatedAt: now });
      const touched = new Set(policy.clients.map((link) => link.clientId));
      if (built.fields.insuredClientId)
        touched.add(built.fields.insuredClientId);
      await this.links.recomputeLinks(scope, [...touched], now, db);
      await recordChanges(db, scope, actor, changes, now);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'policy',
          entityId: policyNo,
          meta: { clientId, fields: changes.map((change) => change.field) },
        },
        db,
      );
    });
  }

  /**
   * POL-7 (open question 12b, decided 14/11/2026): a policy entered by hand by mistake is deleted,
   * by whoever may edit the client, while it is at most 7 days old and no Success import has written
   * it. The audit keeps what it was; the client's links are worked out again without it.
   */
  async deletePolicy(
    actor: Actor,
    clientId: string,
    policyNo: string,
  ): Promise<void> {
    const scope = this.access.scopeOf(actor);
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      await this.access.ownedClient(actor, clientId, db);
      const policy = await lockClientPolicy(db, scope, clientId, policyNo);
      if (!policy) throw notFound();
      if (!policyDeletable(policy, now))
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.PolicyNotDeletable,
        );
      await deletePolicyRow(db, scope, policy.id);
      await this.links.recomputeLinks(
        scope,
        [...new Set(policy.clients.map((link) => link.clientId))],
        now,
        db,
      );
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'policy',
          entityId: policyNo,
          meta: {
            clientId,
            agentCode: policy.servicingAgentCode,
            createdAt: policy.createdAt.toISOString(),
            products: policy.products.length,
          },
        },
        db,
      );
    });
  }
}
