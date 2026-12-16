import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, pgError } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { TeamActivityService } from '../../notifications/notifications.api.js';
import { ClientAccess } from '../shared/client.access.js';
import { POLICY_NO } from '../shared/client.constants.js';
import { ClientLinksService } from '../shared/client-links.service.js';
import type { CreatePolicyDto } from './policy.dto.js';
import { insertPolicyRow, policyNoTaken } from './policy.queries.js';
import type { BuiltPolicy } from './policy.rules.js';
import { PolicyBuilderService } from './policy-builder.service.js';

/** POL-1 to POL-3, POL-6: a policy entered by hand. */
@Injectable()
export class PolicyCreateService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly builder: PolicyBuilderService,
    private readonly links: ClientLinksService,
    private readonly audit: AuditService,
    private readonly team: TeamActivityService,
  ) {}

  /** POL-2: 9 digits, not in the GA yet. `path` points the error at the right field of a form. */
  private async assertNewPolicy(
    scope: Scope,
    policyNo: string,
    path: string,
    db: EntityManager,
  ) {
    if (!POLICY_NO.test(policyNo))
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.InvalidPolicyNo,
        { issues: [{ path, message: ErrorCode.InvalidPolicyNo }] },
      );
    const taken = await policyNoTaken(db, scope, policyNo);
    if (taken)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PolicyExists, {
        issues: [{ path, message: ErrorCode.PolicyExists }],
      });
  }

  /** POL-2 + POL-6: writes a new policy served by one agent at 100%, and audits it. */
  async insertPolicy(
    scope: Scope,
    actor: Actor,
    policyNo: string,
    built: BuiltPolicy,
    now: Date,
    db: EntityManager,
  ): Promise<void> {
    await insertPolicyRow(db, {
      tenantId: scope.tenantId,
      policyNo,
      ...built.fields,
      servicingAgentCode: built.agentCode,
      agents: [
        {
          agentCode: built.agentCode,
          splitPercent: 100,
          isServicing: true,
          startedAt: now,
        },
      ],
      currentAgentCodes: [built.agentCode],
      clients: built.clients,
      products: built.products,
      origin: 'MANUAL',
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
    });
    // POL-6
    await this.audit.record(
      {
        tenantId: scope.tenantId,
        userId: actor.id,
        action: AuditAction.Create,
        entity: 'policy',
        entityId: policyNo,
        meta: {
          clientId: (built.fields.holderClientId as string | undefined) ?? null,
          agentCode: built.agentCode,
          products: built.products.length,
        },
      },
      db,
    );
  }

  /** POL-1 to POL-3, POL-6 */
  async addPolicy(
    actor: Actor,
    clientId: string,
    dto: CreatePolicyDto,
  ): Promise<{ policyNo: string }> {
    const scope = this.access.scopeOf(actor);
    const now = new Date();
    try {
      await this.tenantDb.run(scope, async (db) => {
        const client = await this.access.ownedClient(actor, clientId, db);
        await this.assertNewPolicy(scope, dto.policyNo, 'policyNo', db);
        const fallback =
          client.agentLinks.find((link) => link.source === 'MANUAL')
            ?.agentCode ?? client.ownerAgentCodes[0];
        const agentCode = await this.access.resolveAgent(
          actor,
          dto.agentCode,
          fallback,
          db,
        );
        const built = await this.builder.buildPolicy(
          actor,
          client,
          dto,
          agentCode,
          db,
        );
        await this.insertPolicy(scope, actor, dto.policyNo, built, now, db);
        await this.links.recomputeLinks(
          scope,
          [
            client.id,
            ...(built.fields.insuredClientId
              ? [built.fields.insuredClientId]
              : []),
          ],
          now,
          db,
        );
        // Decided 09/12/2026: the direct manager, the GA director and Admin hear of it
        await this.team.tell(actor, { kind: 'POLICY_NEW' }, client.id, db);
      });
    } catch (error) {
      if (pgError(error)?.constraint === 'policies_no_key')
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PolicyExists);
      throw error;
    }
    return { policyNo: dto.policyNo };
  }
}
