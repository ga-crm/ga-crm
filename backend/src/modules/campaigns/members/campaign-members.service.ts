import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AccessService } from '../../access/access.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import {
  insertSeminarContacts,
  LeadAccess,
  visibleLeads,
} from '../../leads/leads.api.js';
import type { Visible } from '../../leads/leads.api.js';
import {
  campaignScope,
  managesCampaigns,
  requireCampaign,
  requireCampaignManage,
} from '../shared/campaign.access.js';
import type { Campaign, MemberStatus } from '../shared/campaign.entities.js';
import { memberLeads } from './seminar-leads.queries.js';
import type { AddMembersDto, UpdateMemberDto } from './campaign-members.dto.js';
import {
  lockMember,
  memberStatuses,
  setMemberStatus,
  upsertMembers,
} from './campaign-members.queries.js';

/** CMP-2: the people of a seminar and their attendance. */
@Injectable()
export class CampaignMembersService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: AccessService,
    private readonly leadAccess: LeadAccess,
    private readonly audit: AuditService,
  ) {}

  /** CMP-2: the seminar's people this person sees, and whether they may mark each one. */
  async rows(
    actor: Actor,
    db: EntityManager,
    scope: Scope,
    campaignId: string,
    visible: Visible,
  ) {
    const rows = await memberLeads(db, scope.tenantId, campaignId, visible);
    // Decided 15/12/2026: a line manager works on their line's leads
    const line = await this.leadAccess.lineOf(actor, db);
    return rows.map((row) => ({
      leadId: row.lead_id,
      fullName: row.full_name,
      assignedAgentCode: row.assigned_agent_code,
      stage: row.stage,
      status: row.status,
      updatedAt: row.updated_at,
      // CMP-2: campaign managers, and whoever works the lead, mark attendance
      canUpdate:
        managesCampaigns(actor) ||
        this.leadAccess.canWork(
          actor,
          { assignedAgentCode: row.assigned_agent_code },
          line,
        ),
    }));
  }

  /** CMP-2: marking a lead ATTENDED writes a SEMINAR contact on it, once. */
  private async attended(
    actor: Actor,
    db: EntityManager,
    scope: Scope,
    campaign: Campaign,
    leads: readonly { id: string; assignedAgentCode: string | null }[],
  ) {
    if (leads.length === 0) return;
    const now = new Date();
    const at =
      campaign.eventAt && campaign.eventAt < now ? campaign.eventAt : now;
    await insertSeminarContacts(
      db,
      leads.map((lead) => ({
        tenantId: scope.tenantId,
        leadId: lead.id,
        agentCode: lead.assignedAgentCode,
        type: 'SEMINAR',
        note: `Tham dự hội thảo ${campaign.name}`,
        occurredAt: at,
        source: 'APP',
        createdBy: actor.id,
        createdAt: now,
      })),
    );
  }

  private async seminar(db: EntityManager, scope: Scope, id: string) {
    const campaign = await requireCampaign(db, scope, id, { lock: true });
    if (campaign.type !== 'SEMINAR')
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.CampaignNotSeminar);
    return campaign;
  }

  /** CMP-2: invite or register up to 200 leads the person sees. */
  async addMembers(
    actor: Actor,
    id: string,
    dto: AddMembersDto,
  ): Promise<{ added: number }> {
    requireCampaignManage(actor);
    const scope = campaignScope(actor);
    const ids = [...new Set(dto.leadIds)];
    return this.tenantDb.run(scope, async (db) => {
      const campaign = await this.seminar(db, scope, id);
      const visible = await this.access.leadAgentCodes(actor, db);
      const leads = await visibleLeads(db, scope.tenantId, ids, visible);
      if (leads.length !== ids.length) throw notFound();
      const before = await memberStatuses(db, scope.tenantId, campaign.id, ids);
      const statusOf = new Map(before.map((row) => [row.lead_id, row.status]));
      const now = new Date();
      await upsertMembers(db, {
        tenantId: scope.tenantId,
        campaignId: campaign.id,
        leadIds: ids,
        status: dto.status,
        updatedBy: actor.id,
        updatedAt: now,
      });
      if (dto.status === 'ATTENDED')
        await this.attended(
          actor,
          db,
          scope,
          campaign,
          leads.filter((lead) => statusOf.get(lead.id) !== 'ATTENDED'),
        );
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'campaign',
          entityId: id,
          meta: { members: ids.length, status: dto.status },
        },
        db,
      );
      return { added: ids.filter((leadId) => !statusOf.has(leadId)).length };
    });
  }

  /** CMP-2: one person's status; campaign managers or whoever works the lead. */
  async updateMember(
    actor: Actor,
    id: string,
    leadId: string,
    dto: UpdateMemberDto,
  ): Promise<void> {
    const scope = campaignScope(actor);
    if (!isId(leadId)) throw notFound();
    await this.tenantDb.run(scope, async (db) => {
      const campaign = await this.seminar(db, scope, id);
      const visible = await this.access.leadAgentCodes(actor, db);
      const member = await lockMember(db, scope.tenantId, campaign.id, leadId);
      const [lead] = await visibleLeads(db, scope.tenantId, [leadId], visible);
      if (!member || !lead) throw notFound();
      const line = await this.leadAccess.lineOf(actor, db);
      if (
        !managesCampaigns(actor) &&
        !this.leadAccess.canWork(actor, lead, line)
      )
        throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.LeadNotYours);
      const status: MemberStatus = dto.status;
      await setMemberStatus(db, scope.tenantId, member.id, {
        status,
        updatedBy: actor.id,
        updatedAt: new Date(),
      });
      if (status === 'ATTENDED' && member.status !== 'ATTENDED')
        await this.attended(actor, db, scope, campaign, [lead]);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'campaign_member',
          entityId: leadId,
          meta: { campaignId: id, from: member.status, to: status },
        },
        db,
      );
    });
  }
}
