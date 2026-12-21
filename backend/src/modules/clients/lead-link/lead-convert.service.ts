import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import {
  insertHistory,
  LeadAccess,
  LeadUpdateService,
  updateLead,
} from '../../leads/leads.api.js';
import { ClientProfileService } from '../profile/client-profile.service.js';
import { ClientAccess } from '../shared/client.access.js';
import { isActiveStatus } from '../shared/client-links.rules.js';
import type { ConvertLeadDto } from './lead-link.dto.js';
import { policyStatusOf } from './lead-link.queries.js';
import { LeadLinkService } from './lead-link.service.js';

/**
 * Decided 10/12/2026 (owner): "Đã chốt" turns a lead into a client. One transaction marks the lead
 * won with the policy number (LEAD-11), adds the client on that policy (MAN-1 to MAN-3) for the
 * lead's agent, and links the two (LEAD-32), so the agent keeps the customer (CUS-4). Each step
 * keeps its own checks and audit (AUD-3); if one fails, nothing is kept.
 *
 * Decided 21/12/2026 (owner): the agent says whether the policy is in force or still waiting to be
 * issued. In force means the contract is issued, so the lead moves on to ISSUED (LEAD-16) as a
 * Success import would move it (LEAD-33); waiting leaves it at SUBMITTED.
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
    private readonly audit: AuditService,
  ) {}

  async convert(
    actor: Actor,
    leadId: string,
    dto: ConvertLeadDto,
  ): Promise<{ clientId: string }> {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const lead = await this.leadAccess.requireLinkable(actor, leadId, db);
      if (lead.linkStatus === 'CONFIRMED' && lead.clientId)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.LeadAlreadyClient);
      // LEAD-11: the number the client is added on is the lead's policy number; decided 22/12/2026
      // (owner): the application number comes with it, kept on the lead
      const { applicationNo, ...client } = dto;
      await this.leads.update(
        actor,
        leadId,
        { careStatus: 'WON', policyNo: dto.policyNo, applicationNo },
        db,
      );
      const { id: clientId } = await this.profiles.create(
        actor,
        { ...client, agentCode: lead.assignedAgentCode ?? undefined },
        db,
      );
      await this.links.link(actor, leadId, { clientId }, db);
      // A number the GA already had keeps its own status, so read what the policy says now
      if (isActiveStatus(await policyStatusOf(db, scope, dto.policyNo)))
        await this.issue(actor, scope, leadId, db);
      return { clientId };
    });
  }

  /** Decided 21/12/2026 (owner): the lead of a client won on a policy in force is ISSUED. */
  private async issue(
    actor: Actor,
    scope: Scope,
    leadId: string,
    db: EntityManager,
  ): Promise<void> {
    const lead = await this.leadAccess.requireLinkable(actor, leadId, db);
    if (lead.stage === 'ISSUED') return;
    const now = new Date();
    await updateLead(
      db,
      { id: leadId, tenantId: scope.tenantId },
      { stage: 'ISSUED', updatedAt: now },
    );
    await insertHistory(db, [
      {
        tenantId: scope.tenantId,
        leadId,
        field: 'stage',
        oldValue: lead.stage,
        newValue: 'ISSUED',
        changedBy: actor.id,
        changedAt: now,
      },
    ]);
    // AUD-4: field names only
    await this.audit.record(
      {
        tenantId: scope.tenantId,
        userId: actor.id,
        action: AuditAction.Update,
        entity: 'lead',
        entityId: leadId,
        meta: { fields: ['stage'] },
      },
      db,
    );
  }
}
