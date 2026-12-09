import { Injectable } from '@nestjs/common';
import { forbidden, notFound } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { seesPhoneOf } from '../../access/access.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { ClientAccess } from '../shared/client.access.js';
import { visibleClientPolicies } from '../shared/client.queries.js';

/** Decided 25/11/2026: a policy's contact address is personal data, revealed on its own. */
@Injectable()
export class PolicyContactService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly audit: AuditService,
  ) {}

  /**
   * The policy's contact address, for someone who may open the client and the policy (CUS-5,
   * CUS-8). Personal data, so every reveal is audited (decided 25/11/2026).
   */
  async contactAddress(
    actor: Actor,
    clientId: string,
    policyNo: string,
  ): Promise<{ contactAddress: string | null }> {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const { reach, client } = await this.access.seenClient(
        actor,
        scope,
        clientId,
        db,
      );
      // PDP-3, changed 03/12/2026: contact data, like the phone, is only for whoever looks after
      // the client, and since 09/12/2026 the GA director; Admin sees the client without it
      if (!seesPhoneOf(actor, client.ownerAgentCodes)) throw forbidden();
      const [policy] = await visibleClientPolicies(
        db,
        scope,
        reach,
        clientId,
        policyNo,
      );
      if (!policy) throw notFound();
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.ViewClient,
          entity: 'policy',
          entityId: policyNo,
          meta: { clientId, field: 'contactAddress' },
        },
        db,
      );
      return { contactAddress: policy.contactAddress };
    });
  }
}
