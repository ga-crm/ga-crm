import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { TeamActivityService } from '../../notifications/notifications.api.js';
import { saveInteraction } from '../activity/lead-activity.queries.js';
import { TaskStoreService } from '../activity/task-store.service.js';
import { LeadNoteImagesService } from '../note-images/lead-note-images.service.js';
import type { UpdateLeadDto } from '../pipeline/lead.dto.js';
import { LeadUpdateService } from '../pipeline/lead-update.service.js';
import { LeadAccess } from '../shared/lead.access.js';
import type { Lead } from '../shared/lead.entities.js';
import { insertHistory, updateLead } from '../shared/lead.queries.js';
import type { AddCareDto } from './care-log.dto.js';
import {
  careTimeOk,
  dueDayOf,
  lateDaysOf,
  leadChangesOf,
  needsNextContact,
  nextContactAt,
  vietnamDay,
} from './care-log.rules.js';

/**
 * Decided 17/12/2026 (owner): "Ghi nhận chăm sóc". One save does four things in one transaction:
 * the care entry in the lead's care log (who, how, when, with what result), which the reports count;
 * the lead's last contact and next contact; and the "Liên hệ lại" task of that day, whose reminder
 * reaches the agent. The result may change the lead's interest or stage (rule 11).
 */
@Injectable()
export class CareLogService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly audit: AuditService,
    private readonly taskStore: TaskStoreService,
    private readonly images: LeadNoteImagesService,
    private readonly updates: LeadUpdateService,
    private readonly team: TeamActivityService,
  ) {}

  async add(actor: Actor, id: string, dto: AddCareDto) {
    const now = new Date();
    const occurredAt = dto.occurredAt ?? now;
    // Rule 9: up to 7 days back, never ahead
    if (!careTimeOk(occurredAt, now))
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.CareTooOld);
    return this.tenantDb.run(this.leadAccess.scopeOf(actor), async (db) => {
      const lead = await this.leadAccess.requireCareGiver(actor, id, db);
      const nextOn = this.nextDay(dto, lead, now);
      const lateDays = lateDaysOf(lead.nextActionAt, occurredAt);
      const entry = await saveInteraction(db, {
        tenantId: lead.tenantId,
        leadId: lead.id,
        agentCode: actor.agentCode ?? lead.assignedAgentCode,
        type: dto.kind,
        result: dto.result,
        nextOn,
        lateDays,
        note: dto.note ?? '',
        occurredAt,
        createdBy: actor.id,
        createdAt: now,
      });
      const images = await this.images.attach(
        db,
        { tenantId: lead.tenantId, leadId: lead.id, uploaderId: actor.id },
        entry.id,
        dto.imageIds,
      );
      await this.markContacted(actor, lead, occurredAt, now, db);
      await this.updates.update(
        actor,
        lead.id,
        this.leadChange(dto, lead, nextOn),
        db,
        true,
      );
      await this.audit.record(
        {
          tenantId: lead.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'lead_care',
          entityId: lead.id,
          meta: {
            kind: dto.kind,
            result: dto.result,
            ...(lateDays !== null && { lateDays }),
            ...(images > 0 && { images }),
          },
        },
        db,
      );
      // Decided 22/12/2026 (owner): a care entry reaches the managers above, the GA director and Admin,
      // as the contacts it replaced on 17/12/2026 did (decided 09/12/2026)
      await this.team.tell(actor, { kind: 'CONTACT' }, lead.id, db);
      return { id: entry.id, nextOn };
    });
  }

  /** Rule 12 and 13: the promised day, required unless the customer refused or the lead is over. */
  private nextDay(dto: AddCareDto, lead: Lead, now: Date): string | null {
    const today = vietnamDay(now);
    const day = dto.nextOn ?? (dto.next ? dueDayOf(dto.next, today) : null);
    if (day && day < today)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    if (!day && needsNextContact(dto.result, lead.stage))
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.CareNextRequired);
    return dto.result === 'REFUSED' ? null : day;
  }

  /** Rule 11 and LEAD-31: the lead's interest or stage, and its next contact with its task. */
  private leadChange(dto: AddCareDto, lead: Lead, nextOn: string | null): UpdateLeadDto {
    const change: UpdateLeadDto = { ...leadChangesOf(dto.result, lead) } as UpdateLeadDto;
    if (nextOn) change.nextActionAt = nextContactAt(nextOn, dto.nextTime);
    // Rule 12: a refusal ends the promise before it, so the lead is not later counted as missing it
    else if (dto.result === 'REFUSED' && lead.nextActionAt)
      change.nextActionAt = null;
    return change;
  }

  /** NOTE-4: the first and last contact, NEW to CONTACTED, and the 48-hour task done. */
  private async markContacted(
    actor: Actor,
    lead: Lead,
    occurredAt: Date,
    now: Date,
    db: EntityManager,
  ): Promise<void> {
    const { tenantId } = lead;
    const patch: Partial<Lead> = { updatedAt: now };
    if (!lead.firstContactAt) patch.firstContactAt = occurredAt;
    if (!lead.lastContactAt || occurredAt > lead.lastContactAt)
      patch.lastContactAt = occurredAt;
    // LEAD-18
    if (lead.stage === 'NEW') {
      await insertHistory(db, {
        tenantId,
        leadId: lead.id,
        field: 'stage',
        oldValue: 'NEW',
        newValue: 'CONTACTED',
        changedBy: actor.id,
        changedAt: now,
      });
      patch.stage = 'CONTACTED';
    }
    await updateLead(db, { id: lead.id, tenantId }, patch);
    await this.taskStore
      .get()
      .completeAutoAssignTasks(db, tenantId, lead.id, now, actor.id);
  }
}
