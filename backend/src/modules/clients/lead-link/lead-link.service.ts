import { HttpStatus, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  notFound,
  pgError,
} from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import type { Lead, LeadHistory } from '../../leads/leads.api.js';
import {
  CampaignStoreService,
  insertHistory,
  isOngoingCare,
  LeadAccess,
  LeadDetailService,
  LeadReassignService,
  leadsToAdvance,
  linkedClientIds,
  linkedLeadOf,
  otherLinkedLead,
  updateLead,
} from '../../leads/leads.api.js';
import { ClientAccess } from '../shared/client.access.js';
import { ClientLinksService } from '../shared/client-links.service.js';
import type { LinkLeadDto, UnlinkLeadDto } from './lead-link.dto.js';
import {
  applicationsOf,
  clientName,
  countClientApplication,
  linkableClient,
  policiesOf,
} from './lead-link.queries.js';
import { canLinkLead, stageFromSuccess } from './lead-link.rules.js';

/** Section 8.8: linking a lead to the client it became (LEAD-32 to LEAD-34). */
@Injectable()
export class LeadLinkService implements OnModuleInit {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly links: ClientLinksService,
    private readonly leadAccess: LeadAccess,
    private readonly leadDetails: LeadDetailService,
    private readonly leadReassign: LeadReassignService,
    private readonly agents: AgentsService,
    private readonly audit: AuditService,
    private readonly campaigns: CampaignStoreService,
  ) {}

  onModuleInit(): void {
    // CUS-4: when a linked lead changes hands, the client follows it
    this.leadReassign.onReassign(async (scope, leadIds, now, db) => {
      const linked = await linkedClientIds(db, scope, leadIds);
      await this.links.recomputeLinks(
        scope,
        linked.map((lead) => lead.client_id),
        now,
        db,
      );
    });
  }

  /** LEAD-32: confirm the client, and the application if the agent knows it. */
  async link(
    actor: Actor,
    id: string,
    dto: LinkLeadDto,
    /** Decided 10/12/2026: inside the transaction of a lead turned into a client. */
    outer?: EntityManager,
  ): Promise<void> {
    const scope = this.access.scopeOf(actor);
    const now = new Date();
    try {
      await this.tenantDb.run(scope, async (db) => {
        const lead = await this.leadAccess.requireLinkable(actor, id, db);
        if (!canLinkLead(lead))
          throw new ApiException(
            HttpStatus.CONFLICT,
            ErrorCode.LeadNotLinkable,
          );
        const reach = await this.access.reach(actor, db);
        const client = await linkableClient(
          db,
          scope,
          reach,
          lead,
          dto.clientId,
        );
        if (!client) throw notFound();
        if (dto.applicationNo) {
          const found = await countClientApplication(
            db,
            scope,
            dto.applicationNo,
            dto.clientId,
          );
          if (!found) throw notFound();
        }
        const [other] = await otherLinkedLead(db, scope, dto.clientId, lead.id);
        if (other)
          throw new ApiException(
            HttpStatus.CONFLICT,
            ErrorCode.ClientAlreadyLinked,
          );
        const before = lead.linkStatus === 'CONFIRMED' ? lead.clientId : null;
        const [replaced] = before ? await clientName(db, scope, before) : [];
        await updateLead(
          db,
          { id: lead.id, tenantId: scope.tenantId },
          {
            clientId: dto.clientId,
            linkStatus: 'CONFIRMED',
            linkedBy: actor.id,
            linkedAt: now,
            updatedAt: now,
            ...(dto.applicationNo && { applicationNo: dto.applicationNo }),
          },
        );
        await insertHistory(db, {
          tenantId: scope.tenantId,
          leadId: lead.id,
          // The lead history names the client (decided 25/11/2026)
          field: 'client',
          oldValue: replaced?.name ?? null,
          newValue: client.name,
          changedBy: actor.id,
          changedAt: now,
        });
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Link,
            entity: 'lead',
            entityId: lead.id,
            meta: {
              clientId: dto.clientId,
              applicationNo: dto.applicationNo,
              ...(before && { replaced: before }),
            },
          },
          db,
        );
        // CUS-4: the lead's assignee now sees and owns the client
        await this.links.recomputeLinks(
          scope,
          [dto.clientId, ...(before ? [before] : [])],
          now,
          db,
        );
      }, outer);
    } catch (error) {
      // Two people linking the same client at once
      if (pgError(error)?.constraint === 'leads_client_link_key')
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.ClientAlreadyLinked,
        );
      throw error;
    }
  }

  /** LEAD-32: undoing a link needs a reason, which the audit keeps. */
  async unlink(actor: Actor, id: string, dto: UnlinkLeadDto): Promise<void> {
    const scope = this.access.scopeOf(actor);
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      const lead = await this.leadAccess.requireLinkable(actor, id, db);
      if (lead.linkStatus !== 'CONFIRMED' || !lead.clientId) throw notFound();
      const clientId = lead.clientId;
      const [client] = await clientName(db, scope, clientId);
      await updateLead(
        db,
        { id: lead.id, tenantId: scope.tenantId },
        {
          linkStatus: 'NONE',
          updatedAt: now,
          clientId: null,
          linkedBy: null,
          linkedAt: null,
        },
      );
      await insertHistory(db, {
        tenantId: scope.tenantId,
        leadId: lead.id,
        field: 'client',
        oldValue: client?.name ?? null,
        note: dto.reason,
        changedBy: actor.id,
        changedAt: now,
      });
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Unlink,
          entity: 'lead',
          entityId: lead.id,
          meta: { clientId, reason: dto.reason },
        },
        db,
      );
      await this.links.recomputeLinks(scope, [clientId], now, db);
    });
  }

  /**
   * LEAD-33: after a Success import, each linked lead moves on to SUBMITTED or ISSUED as the data
   * shows, never back. A removed lead stays as it is. History carries the import, and each move is
   * audited with it. Returns how many leads moved.
   */
  async advanceLinkedLeads(
    scope: Scope,
    importId: string,
    userId: string,
    now: Date,
    db: EntityManager,
  ): Promise<number> {
    const leads = await leadsToAdvance(db, scope);
    if (leads.length === 0) return 0;
    const ids = leads.flatMap((lead) => lead.clientId ?? []);
    const applications = await applicationsOf(db, scope, ids);
    const policies = await policiesOf(db, scope, ids);
    const rows: Partial<LeadHistory>[] = [];
    let moved = 0;
    for (const lead of leads) {
      const next = stageFromSuccess(lead, {
        applications: applications.filter(
          (item) => item.clientId === lead.clientId,
        ),
        policies: policies.filter((policy) =>
          policy.clients.some(
            (link) =>
              link.clientId === lead.clientId &&
              link.role === 'PO' &&
              !link.endedAt,
          ),
        ),
      });
      if (!next) continue;
      moved++;
      const patch: Partial<Lead> = {
        stage: next.stage,
        updatedAt: now,
        lastImportId: importId,
      };
      const log = (field: string, oldValue: string | null, newValue: string) =>
        rows.push({
          tenantId: scope.tenantId,
          leadId: lead.id,
          field,
          oldValue,
          newValue,
          importId,
          changedBy: userId,
          changedAt: now,
        });
      log('stage', lead.stage, next.stage);
      // LEAD-33: an application makes the lead won, unless it already has a care status.
      // Decided 20/12/2026 (owner): a lead still being cared for (high or low) is won by it too
      if (!lead.careStatus || isOngoingCare(lead.careStatus)) {
        patch.careStatus = 'WON';
        log('careStatus', lead.careStatus, 'WON');
      }
      if (!lead.applicationNo && next.applicationNo)
        patch.applicationNo = next.applicationNo;
      if (!lead.policyNo && next.policyNo) patch.policyNo = next.policyNo;
      await updateLead(db, { id: lead.id, tenantId: scope.tenantId }, patch);
      // AUD-4: field names only, because the values are personal data
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId,
          action: AuditAction.Update,
          entity: 'lead',
          entityId: lead.id,
          meta: {
            importId,
            fields: Object.keys(patch).filter(
              (field) => field !== 'updatedAt' && field !== 'lastImportId',
            ),
          },
        },
        db,
      );
    }
    if (rows.length > 0) await insertHistory(db, rows);
    return moved;
  }

  /** LEAD-34: the lead a client came from, for the client page. */
  async linkedLead(actor: Actor, clientId: string, outer?: EntityManager) {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(
      scope,
      async (db) => {
        const lead = await linkedLeadOf(db, scope, clientId);
        if (!lead) return null;
        const campaign = lead.campaignId
          ? (
              await this.campaigns
                .get()
                .campaignNames(db, scope, [lead.campaignId])
            ).get(lead.campaignId)
          : undefined;
        const names = await this.agents.namesByCode(
          scope,
          lead.assignedAgentCode ? [lead.assignedAgentCode] : [],
          db,
        );
        const canOpen = await this.leadDetails
          .assertVisible(actor, lead.id)
          .then(
            () => true,
            () => false,
          );
        return {
          id: lead.id,
          fullName: lead.fullName,
          stage: lead.stage,
          source: lead.source,
          campaignName: campaign ?? null,
          assignedAgentCode: lead.assignedAgentCode,
          agentName: lead.assignedAgentCode
            ? (names.get(lead.assignedAgentCode) ?? null)
            : null,
          linkedAt: lead.linkedAt,
          // TEN-3: the page only offers a link to someone who may open the lead
          canOpen,
        };
      },
      outer,
    );
  }
}
