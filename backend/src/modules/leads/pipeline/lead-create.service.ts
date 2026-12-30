import { HttpStatus, Injectable } from '@nestjs/common';
import type { DeepPartial } from 'typeorm';
import { ApiException, ErrorCode, forbidden } from '../../../common/errors.js';
import { normalizeName, parsePhone } from '../../../common/normalize.js';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import { newId } from '../../../core/persistence/ids.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { GeoService } from '../../geo/geo.api.js';
import {
  NotificationsService,
  TeamActivityService,
} from '../../notifications/notifications.api.js';
import { ProductsService } from '../../products/products.api.js';
import { LeadAssignmentService } from '../assignment/lead-assignment.service.js';
import { LeadOptionsService } from '../options/lead-options.service.js';
import { LeadAccess } from '../shared/lead.access.js';
import type { Lead } from '../shared/lead.entities.js';
import { today } from '../shared/lead.rules.js';
import type { CreateLeadDto } from './lead-create.dto.js';
import {
  insertInteraction,
  insertLead,
  insertLeadRow,
  isDuplicatePhone,
  leadByPhone,
} from './lead-pipeline.queries.js';
import { CampaignStoreService } from '../shared/campaign-store.service.js';
import { liveLeadNames } from '../shared/lead-lookups.queries.js';
import type { FormCampaign } from '../shared/campaign-store.service.js';

/** LEAD-2, LEAD-3, CMP-4: a new lead, by hand or from a campaign's public form. */
@Injectable()
export class LeadCreateService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly agents: AgentsService,
    private readonly audit: AuditService,
    private readonly leadOptions: LeadOptionsService,
    private readonly notifications: NotificationsService,
    private readonly products: ProductsService,
    private readonly geo: GeoService,
    private readonly assignment: LeadAssignmentService,
    private readonly campaignStore: CampaignStoreService,
    private readonly team: TeamActivityService,
  ) {}

  /** Decided 16/12/2026: team notices name the leads they list (section 6.2). */
  onModuleInit(): void {
    this.team.onRecordNames('leads', liveLeadNames);
  }

  /**
   * LEAD-3 and LEAD-2. `ownerAgentCode` is for internal callers (FAM-6): a manager's lead goes to
   * that agent rather than staying unassigned. An agent's own lead is always theirs (LEAD-2).
   */
  async create(
    actor: Actor,
    dto: CreateLeadDto,
    // `systemSource`: the system names the source, not the person (a relative of a client)
    options: { ownerAgentCode?: string; systemSource?: boolean } = {},
  ) {
    const scope = this.leadAccess.scopeOf(actor);
    const manages = this.leadAccess.manages(actor);
    if (!manages && !actor.agentCode) throw forbidden();
    if (!manages && (dto.campaignId || dto.assignedAgentCode))
      throw forbidden();

    const phone = parsePhone(dto.phone);
    if (!phone)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidPhone);

    // LEAD-2: an agent's own lead is always theirs
    const agentCode = manages
      ? (dto.assignedAgentCode ?? options.ownerAgentCode)
      : actor.agentCode;
    try {
      return await this.tenantDb.run(scope, async (db) => {
        const conflict = await this.leadAccess.phoneConflict(
          actor,
          scope,
          phone,
          db,
        );
        if (conflict) throw conflict;
        if (dto.campaignId)
          await this.campaignStore
            .get()
            .requireCampaign(db, scope, dto.campaignId);
        if (manages && agentCode) {
          const known = await this.agents.onTree(scope, [agentCode], db);
          if (known.size === 0)
            throw new ApiException(
              HttpStatus.BAD_REQUEST,
              ErrorCode.AgentNotFound,
            );
        }
        const now = new Date();
        // OPT-13: the source as the catalogue knows it
        const source = options.systemSource
          ? await this.leadOptions.sourceOrUndetermined(
              scope,
              actor.id,
              dto.source,
              db,
            )
          : await this.leadOptions.resolveSource(scope, dto.source, db);
        await this.checkChoices(scope, dto, db);
        const lead = await insertLead(
          db,
          this.newLead(scope, actor, dto, phone, source, manages, now),
        );
        const noteId = await this.firstNote(db, lead, actor, dto.note, agentCode);
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Create,
            entity: 'lead',
            entityId: lead.id,
            meta: { origin: lead.origin, source: dto.source },
          },
          db,
        );
        if (agentCode)
          await this.assignment.assignMany(
            [lead],
            agentCode,
            actor,
            scope,
            now,
            db,
            { keepSeen: !manages },
          );
        // Decided 09/12/2026: the direct manager, the GA director and Admin hear of it
        await this.team.tell(actor, { kind: 'LEAD_NEW' }, lead.id, db);
        return { id: lead.id, ...(noteId && { noteId }) };
      });
    } catch (error) {
      if (isDuplicatePhone(error))
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PhoneExists);
      throw error;
    }
  }

  /**
   * LEAD-3: the note a lead comes with. Its id goes back to the person, whose images for it follow
   * once the lead exists (decided 30/12/2026, owner).
   */
  private async firstNote(
    db: EntityManager,
    lead: Lead,
    actor: Actor,
    note: string | undefined,
    agentCode: string | null | undefined,
  ): Promise<string | undefined> {
    if (!note) return undefined;
    const id = newId();
    await insertInteraction(db, {
      id,
      tenantId: lead.tenantId,
      leadId: lead.id,
      agentCode: actor.agentCode ?? agentCode ?? null,
      type: 'NOTE',
      note,
      occurredAt: lead.createdAt,
      initial: true,
      createdBy: actor.id,
      createdAt: lead.createdAt,
    });
    return id;
  }

  /** LEAD-3: the fields of a lead written by hand. */
  private newLead(
    scope: Scope,
    actor: Actor,
    dto: CreateLeadDto,
    phone: string,
    source: string,
    manages: boolean,
    now: Date,
  ): DeepPartial<Lead> {
    // Decided 26/11/2026: a province (or one a typed name gives) and a commune of it
    const place = this.geo.place(
      dto.provinceCode ?? this.geo.matchProvince(dto.province),
      dto.wardCode ?? null,
    );
    return {
      tenantId: scope.tenantId,
      fullName: dto.fullName,
      nameNorm: normalizeName(dto.fullName),
      phone,
      source,
      email: dto.email ?? null,
      province: place.province?.name ?? dto.province ?? null,
      provinceCode: place.province?.code ?? null,
      wardCode: place.ward?.code ?? null,
      addressLine: dto.addressLine ?? null,
      gender: dto.gender ?? null,
      dob: dto.dob ?? null,
      // Decided 30/12/2026 (owner): its images follow once the lead exists
      description: dto.description || null,
      campaignId: dto.campaignId ?? null,
      // An empty choice from a form is no choice
      productCode: dto.productCode || null,
      interest: dto.interest || null,
      leadDate: today(now),
      stage: 'NEW',
      origin: manages ? 'GA' : 'FC_OWN',
      // LEAD-3 (26/11/2026): no answer yet is no consent
      consentMarketing: dto.consent ?? false,
      consentAt: dto.consent ? now : null,
      consentSource: dto.consent ? 'CRM_FORM' : null,
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
      // Their own lead is not news to them
      ...(!manages && { assigneeViewedAt: now }),
    };
  }

  /** The interest and the product a new lead names exist and are shown. */
  private async checkChoices(
    scope: Scope,
    dto: CreateLeadDto,
    db: EntityManager,
  ): Promise<void> {
    // OPT-8: an interest shown in the GA's catalogue (decided 20/12/2026, owner)
    if (dto.interest)
      await this.leadOptions.assertUsable(
        scope,
        'interest',
        dto.interest,
        null,
        db,
      );
    // TENANT-5: a shown product of the shared catalogue
    if (dto.productCode)
      await this.products.usable(db, [
        { code: dto.productCode, path: 'productCode' },
      ]);
  }

  /**
   * CMP-4: what the public form writes. A new number becomes a lead (PUBLIC_FORM, unassigned,
   * consent with time and IP hash); a known number gets a note on its lead and the assignee is told.
   * The caller answers the same either way, so the form never reveals that a number exists.
   */
  async createFromForm(
    campaign: FormCampaign,
    input: {
      fullName: string;
      phone: string;
      email?: string;
      province?: string;
      need?: string;
    },
    ipHash: string,
  ): Promise<void> {
    const scope: Scope = { tenantId: campaign.tenantId };
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      const known = await leadByPhone(db, scope.tenantId, input.phone);
      let leadId: string;
      if (known) {
        leadId = known.id;
        await insertInteraction(db, {
          tenantId: scope.tenantId,
          leadId,
          agentCode: known.assignedAgentCode,
          type: 'NOTE',
          note: `Đăng ký lại qua form ${campaign.name}${input.need ? `: ${input.need}` : ''}`,
          occurredAt: now,
          source: 'FORM',
          createdAt: now,
        });
        if (known.assignedAgentCode)
          await this.notifications.notifyAgentLater(
            scope,
            known.assignedAgentCode,
            {
              type: 'FORM_REREGISTERED',
              data: { leadId },
              link: `/leads/${leadId}`,
            },
            { db },
          );
      } else {
        leadId = newId();
        // CMP-4: the source is the campaign's channel when the GA lists it; the channel is free
        // text, so it no longer adds a source (decided 22/12/2026, owner)
        const source = await this.leadOptions.sourceOrUndetermined(
          scope,
          null,
          campaign.channel,
          db,
        );
        await insertLeadRow(db, {
          id: leadId,
          tenantId: scope.tenantId,
          fullName: input.fullName,
          nameNorm: normalizeName(input.fullName),
          phone: input.phone,
          source,
          email: input.email ?? null,
          province: input.province ?? null,
          provinceCode: this.geo.matchProvince(input.province),
          productInterest: input.need ?? null,
          campaignId: campaign.id,
          leadDate: today(now),
          stage: 'NEW',
          origin: 'PUBLIC_FORM',
          consentMarketing: true,
          consentAt: now,
          consentSource: 'PUBLIC_FORM',
          consentIpHash: ipHash,
          createdAt: now,
          updatedAt: now,
        });
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: null,
            action: AuditAction.Create,
            entity: 'lead',
            entityId: leadId,
            meta: { origin: 'PUBLIC_FORM', campaignId: campaign.id },
          },
          db,
        );
      }
      // CMP-2: registering on a seminar's form makes the person a registered member
      if (campaign.type === 'SEMINAR')
        await this.campaignStore
          .get()
          .registerMember(db, scope.tenantId, campaign.id, leadId, now);
    });
  }
}
