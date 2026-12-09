import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { LeadAccess, LeadUpdateService } from '../../leads/leads.api.js';
import { ClientProfileService } from '../profile/client-profile.service.js';
import { ClientAccess } from '../shared/client.access.js';
import type { ConvertLeadDto } from './lead-link.dto.js';
import { LeadLinkService } from './lead-link.service.js';

/**
 * Decided 10/12/2026 (owner): "Đã chốt" turns a lead into a client. One transaction marks the lead
 * won with the policy number (LEAD-11), adds the client on that policy (MAN-1 to MAN-3) for the
 * lead's agent, and links the two (LEAD-32), so the agent keeps the customer (CUS-4). Each step
 * keeps its own checks and audit (AUD-3); if one fails, nothing is kept.
 */
@Injectable()
export class LeadConvertService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly leadAccess: LeadAccess,
    private readonly leads: LeadUpdateService,
    private readonly profiles: ClientProfileService,
    private readonly links: LeadLinkService,
  ) {}

  async convert(
    actor: Actor,
    leadId: string,
    dto: ConvertLeadDto,
  ): Promise<{ clientId: string }> {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const lead = await this.leadAccess.requireWorkable(actor, leadId, db);
      if (lead.linkStatus === 'CONFIRMED' && lead.clientId)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.LeadAlreadyClient);
      // LEAD-11: the number the client is added on is the lead's policy number
      await this.leads.update(
        actor,
        leadId,
        { careStatus: 'WON', policyNo: dto.policyNo },
        db,
      );
      const { id: clientId } = await this.profiles.create(
        actor,
        { ...dto, agentCode: lead.assignedAgentCode ?? undefined },
        db,
      );
      await this.links.link(actor, leadId, { clientId }, db);
      return { clientId };
    });
  }
}
