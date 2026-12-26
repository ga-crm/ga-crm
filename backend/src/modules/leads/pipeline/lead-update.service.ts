import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, forbidden } from '../../../common/errors.js';
import { normalizeName, parsePhone } from '../../../common/normalize.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { GeoService } from '../../geo/geo.api.js';
import { TeamActivityService } from '../../notifications/notifications.api.js';
import { ProductsService } from '../../products/products.api.js';
import { LeadReleaseService } from '../assignment/lead-release.service.js';
import { LeadDescriptionImagesService } from '../note-images/lead-description-images.service.js';
import { LeadOptionsService } from '../options/lead-options.service.js';
import { LeadAccess } from '../shared/lead.access.js';
import type { Lead } from '../shared/lead.entities.js';
import { insertHistory, updateLead } from '../shared/lead.queries.js';
import {
  APPLICATION_NO,
  NEXT_ACTION_TASK_TITLE,
  POLICY_NO,
} from '../shared/lead.rules.js';
import type { UpdateLeadDto } from './lead.dto.js';
import { isDuplicatePhone } from './lead-pipeline.queries.js';
import {
  type Classification,
  editLead,
  type LeadEdit,
  caresFor,
  reasonFits,
  releaseReasonOf,
  loggedStage,
  numbersMissing,
  stageAfter,
} from './lead-update.rules.js';
import { TaskStoreService } from '../activity/task-store.service.js';
import { CampaignStoreService } from '../shared/campaign-store.service.js';

const INFO_FIELDS = ['dob', 'province', 'email'] as const;

/** Section 17.7 PATCH: changing a lead's fields, its classification and its stage. */
@Injectable()
export class LeadUpdateService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly audit: AuditService,
    private readonly leadOptions: LeadOptionsService,
    private readonly products: ProductsService,
    private readonly geo: GeoService,
    private readonly releases: LeadReleaseService,
    private readonly taskStore: TaskStoreService,
    private readonly campaignStore: CampaignStoreService,
    private readonly team: TeamActivityService,
    private readonly descriptionImages: LeadDescriptionImagesService,
  ) {}

  /**
   * Section 17.7 PATCH, with LEAD-8, LEAD-11, LEAD-13, LEAD-17, LEAD-19 and LEAD-31.
   * `outer`: decided 10/12/2026, inside the transaction of a lead turned into a client. `care`:
   * decided 17/12/2026, a care entry changes the lead for whoever may write it, a supporter included.
   */
  async update(
    actor: Actor,
    id: string,
    dto: UpdateLeadDto,
    outer?: EntityManager,
    care = false,
  ) {
    const scope = this.leadAccess.scopeOf(actor);
    const manages = this.leadAccess.manages(actor);
    const work = async (db: EntityManager) => {
      const lead = care
        ? await this.leadAccess.requireCareGiver(actor, id, db)
        : await this.leadAccess.requireWorkable(actor, id, db);
      if (
        !manages &&
        (dto.source !== undefined || dto.campaignId !== undefined)
      )
        throw forbidden();
      const now = new Date();
      const stageBefore = lead.stage;
      const edit = editLead(lead, scope.tenantId, actor.id, now);

      await this.applyContact(actor, scope, dto, edit, db);
      await this.descriptionImages.change(db, { ...scope, leadId: lead.id, uploaderId: actor.id }, dto, edit.log);
      await this.applyOrigin(actor, scope, dto, edit, db);
      // LEAD-19: an explicit stage. LOST and SUBMITTED imply a care status with its requirements
      this.checkStageTarget(dto, lead, manages);
      const before = await this.applyClassification(
        scope,
        dto,
        edit,
        manages,
        db,
      );
      this.applyNumbers(dto, edit);
      this.applyStage(dto, edit, before);
      await this.applyNextAction(actor, scope, dto, edit, db);
      if (caresFor(actor, lead, edit.rows)) edit.set('caredAt', now);
      await this.saveChanges(actor, scope, id, edit, db);

      const reason = releaseReasonOf(lead, before);
      const released = reason
        ? (await this.releases.release(scope, [lead], reason, actor, now, db))
            .length > 0
        : false;
      // Decided 09/12/2026: managers hear of a drop or a move, once per change
      if (reason)
        await this.team.tell(actor, { kind: 'LEAD_DROPPED' }, lead.id, db);
      else if (lead.stage !== stageBefore)
        await this.team.tell(
          actor,
          { kind: 'LEAD_STAGE', stage: lead.stage },
          lead.id,
          db,
        );
      return {
        id,
        stage: lead.stage,
        interest: lead.interest,
        careStatus: lead.careStatus,
        released,
      };
    };
    try {
      return await this.tenantDb.run(scope, work, outer);
    } catch (error) {
      if (isDuplicatePhone(error))
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PhoneExists);
      throw error;
    }
  }

  /** The person's name, phone, details and place. */
  private async applyContact(
    actor: Actor,
    scope: Scope,
    dto: UpdateLeadDto,
    { lead, set, log, change }: LeadEdit,
    db: EntityManager,
  ): Promise<void> {
    if (dto.fullName !== undefined) {
      change('fullName', dto.fullName);
      set('nameNorm', normalizeName(dto.fullName));
    }
    if (dto.phone !== undefined) {
      const phone = parsePhone(dto.phone);
      if (!phone)
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidPhone);
      if (phone !== lead.phone) {
        const conflict = await this.leadAccess.phoneConflict(
          actor,
          scope,
          phone,
          db,
        );
        if (conflict) throw conflict;
        change('phone', phone);
      }
    }
    for (const field of INFO_FIELDS)
      if (dto[field] !== undefined) change(field, dto[field]);
    // Decided 26/11/2026: a new province drops a commune of the old one; the history names them
    if (dto.provinceCode !== undefined || dto.wardCode !== undefined) {
      const provinceCode =
        dto.provinceCode !== undefined ? dto.provinceCode : lead.provinceCode;
      const wardCode =
        dto.wardCode !== undefined
          ? dto.wardCode
          : provinceCode === lead.provinceCode
            ? lead.wardCode
            : null;
      const place = this.geo.place(provinceCode, wardCode);
      if ((place.province?.code ?? null) !== lead.provinceCode) {
        change('province', place.province?.name ?? null);
        set('provinceCode', place.province?.code ?? null);
      }
      if ((place.ward?.code ?? null) !== lead.wardCode) {
        log(
          'ward',
          this.geo.ward(lead.wardCode)?.name ?? null,
          place.ward?.name ?? null,
        );
        set('wardCode', place.ward?.code ?? null);
      }
    }
    if (dto.addressLine !== undefined) change('addressLine', dto.addressLine);
    // Decided 03/12/2026: a column of the GA's lead file that only an import could set
    if (dto.description !== undefined) change('description', dto.description);
  }

  /** The product of interest, the consent, and where the lead came from. */
  private async applyOrigin(
    actor: Actor,
    scope: Scope,
    dto: UpdateLeadDto,
    { lead, now, set, log, change }: LeadEdit,
    db: EntityManager,
  ): Promise<void> {
    // TENANT-5: the product of interest; the one already set may stay even if hidden since
    if (dto.productCode !== undefined) {
      if (dto.productCode)
        await this.products.usable(
          db,
          [{ code: dto.productCode, path: 'productCode' }],
          new Set(lead.productCode ? [lead.productCode] : []),
        );
      change('productCode', dto.productCode || null);
    }
    if (dto.consent !== undefined && dto.consent !== lead.consentMarketing) {
      log('consent', lead.consentMarketing, dto.consent);
      set('consentMarketing', dto.consent);
      // PDP-5: when and how it was given
      set('consentAt', dto.consent ? now : null);
      set('consentSource', dto.consent ? 'CRM_FORM' : null);
    }
    // Decided 22/12/2026 (owner): both are picked from the GA's lists, never typed
    for (const [field, value] of Object.entries(
      await this.leadOptions.resolveOrigins(scope, dto, lead, db),
    ))
      change(field as 'source' | 'phoneSource', value);
    if (dto.campaignId !== undefined) {
      if (dto.campaignId)
        await this.campaignStore
          .get()
          .requireCampaign(db, scope, dto.campaignId);
      const next = dto.campaignId || null;
      if (next !== lead.campaignId) {
        log('campaign', lead.campaignId, next);
        set('campaignId', next);
      }
    }
  }

  /** LEAD-19: no move back to NEW; only a manager moves a lead to or from ISSUED. */
  private checkStageTarget(dto: UpdateLeadDto, lead: Lead, manages: boolean) {
    const target = dto.stage;
    if (target !== undefined && target !== lead.stage) {
      if (target === 'NEW')
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
      if (!manages && (target === 'ISSUED' || lead.stage === 'ISSUED'))
        throw forbidden();
    }
  }

  /** The interest, care status and lost reason; returns what the lead had before. */
  private async applyClassification(
    scope: Scope,
    dto: UpdateLeadDto,
    { lead, change }: LeadEdit,
    manages: boolean,
    db: EntityManager,
  ): Promise<Classification> {
    const target = dto.stage;
    const interestBefore = lead.interest;
    if (dto.interest !== undefined && dto.interest !== lead.interest) {
      // LEAD-14 dropped 20/12/2026 (owner): the agent manages the interest of their own leads
      // LEAD-15
      await this.leadOptions.assertUsable(
        scope,
        'interest',
        dto.interest,
        lead.interest,
        db,
      );
      change('interest', dto.interest);
    }

    const careBefore = lead.careStatus;
    const impliedCare =
      target === 'LOST'
        ? 'DROPPED'
        : target === 'SUBMITTED'
          ? 'WON'
          : undefined;
    if (dto.careStatus !== undefined && dto.careStatus !== null)
      await this.leadOptions.assertUsable(
        scope,
        'care_status',
        dto.careStatus,
        lead.careStatus,
        db,
      );
    const nextCare = dto.careStatus ?? impliedCare;
    if (nextCare !== undefined) change('careStatus', nextCare);
    if (!reasonFits(dto.lostReason, lead.careStatus))
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    if (dto.lostReason !== undefined) change('lostReason', dto.lostReason);
    return { interestBefore, careBefore };
  }

  /** The application and policy numbers, then LEAD-11 on the final values. */
  private applyNumbers(dto: UpdateLeadDto, { lead, change }: LeadEdit): void {
    if (dto.applicationNo !== undefined) {
      if (dto.applicationNo && !APPLICATION_NO.test(dto.applicationNo))
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.InvalidApplicationNo,
        );
      change('applicationNo', dto.applicationNo);
    }
    if (dto.policyNo !== undefined) {
      if (dto.policyNo && !POLICY_NO.test(dto.policyNo))
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.InvalidPolicyNo,
        );
      change('policyNo', dto.policyNo);
    }
    // LEAD-11, LEAD-19: checked on the final values, so numbers can arrive with the status or before it
    const missing = numbersMissing(dto.stage, lead);
    if (missing) throw new ApiException(HttpStatus.BAD_REQUEST, missing);
    // Decided 15/12/2026 (owner): Chốt xịt no longer asks for a reason (LEAD-11 changed)
  }

  /** LEAD-13 first contact, then the stage (LEAD-19, OPT-7). */
  private applyStage(
    dto: UpdateLeadDto,
    { lead, now, rows, set, change }: LeadEdit,
    before: Classification,
  ): void {
    const target = dto.stage;
    const classified =
      lead.interest !== before.interestBefore ||
      lead.careStatus !== before.careBefore;
    // LEAD-13
    if (classified && !lead.firstContactAt) set('firstContactAt', now);

    const stage = loggedStage(lead, stageAfter(lead, target, before), target);
    if (!stage)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.ContactFirst);
    if (stage !== lead.stage) {
      change('stage', stage);
      // LEAD-19: the note given with a manual move
      if (target !== undefined && dto.stageNote)
        rows[rows.length - 1].note = dto.stageNote;
    }
  }

  /** LEAD-31: a new next action replaces its open task. */
  private async applyNextAction(
    actor: Actor,
    scope: Scope,
    dto: UpdateLeadDto,
    { lead, now, set, log }: LeadEdit,
    db: EntityManager,
  ): Promise<void> {
    if (dto.nextActionAt === undefined) return;
    const before = lead.nextActionAt?.getTime() ?? null;
    const after = dto.nextActionAt?.getTime() ?? null;
    if (before === after) return;
    log('nextAction', lead.nextActionAt, dto.nextActionAt);
    set('nextActionAt', dto.nextActionAt ?? null);
    await this.taskStore
      .get()
      .cancelNextActionTasks(db, scope.tenantId, lead.id);
    if (dto.nextActionAt)
      await this.taskStore.get().insertTasks(db, {
        tenantId: scope.tenantId,
        leadId: lead.id,
        agentCode: lead.assignedAgentCode,
        title: NEXT_ACTION_TASK_TITLE,
        dueAt: dto.nextActionAt,
        status: 'OPEN',
        source: 'NEXT_ACTION',
        createdBy: actor.id,
        createdAt: now,
      });
  }

  /** Writes the changed fields, their history and the audit row, when anything changed. */
  private async saveChanges(
    actor: Actor,
    scope: Scope,
    id: string,
    { lead, now, rows, dirty, set }: LeadEdit,
    db: EntityManager,
  ): Promise<void> {
    if (rows.length === 0) return;
    set('updatedAt', now);
    await updateLead(
      db,
      { id: lead.id, tenantId: scope.tenantId },
      Object.fromEntries([...dirty].map((field) => [field, lead[field]])),
    );
    await insertHistory(db, rows);
    await this.audit.record(
      {
        tenantId: scope.tenantId,
        userId: actor.id,
        action: AuditAction.Update,
        entity: 'lead',
        entityId: id,
        // AUD-4: field names only, because the values are personal data
        meta: { fields: [...new Set(rows.map((row) => row.field))] },
      },
      db,
    );
  }
}
