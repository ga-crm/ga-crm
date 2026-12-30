import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { TeamActivityService } from '../../notifications/notifications.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import type { Lead } from '../shared/lead.entities.js';
import { insertHistory, updateLead } from '../shared/lead.queries.js';
import type { AddLeadActivityDto, EditNoteDto } from './lead-activity.dto.js';
import { LeadNoteImagesService } from '../note-images/lead-note-images.service.js';
import { NOTE_IMAGE_RULES, NOTE_EDIT_MS } from '../note-images/lead-note-images.rules.js';
import { imagesOfLead, removeNoteImages } from '../note-images/lead-note-images.queries.js';
import {
  deleteInteraction,
  findInteraction,
  saveInteraction,
  updateInteraction,
} from './lead-activity.queries.js';
import { TaskStoreService } from '../activity/task-store.service.js';
import { CARE_DELETE_MS } from '../care/care-log.rules.js';

/** NOTE-2, NOTE-4, NOTE-8: the assignee's notes and recorded contacts on a lead. */
@Injectable()
export class LeadNotesService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly audit: AuditService,
    private readonly taskStore: TaskStoreService,
    private readonly team: TeamActivityService,
    private readonly images: LeadNoteImagesService,
  ) {}

  /**
   * NOTE-8: the author changes their own entry within 24 hours. The text before goes to the lead's
   * history; a contact (CALL, ZALO, MEETING) keeps its type and time, so only its text changes.
   */
  private async ownRecentNote(
    actor: Actor,
    id: string,
    noteId: string,
    db: EntityManager,
  ) {
    const lead = await this.leadAccess.requireVisible(actor, id, db);
    const note = await findInteraction(db, {
      id: noteId,
      tenantId: lead.tenantId,
      leadId: lead.id,
    });
    if (!note) throw notFound();
    if (
      note.createdBy !== actor.id ||
      (note.source ?? 'APP') !== 'APP' ||
      Date.now() - note.createdAt.getTime() > NOTE_EDIT_MS
    )
      throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.NoteNotEditable);
    return { lead, note };
  }

  async editNote(
    actor: Actor,
    id: string,
    noteId: string,
    dto: EditNoteDto,
  ): Promise<void> {
    await this.tenantDb.run(this.leadAccess.scopeOf(actor), async (db) => {
      const { lead, note } = await this.ownRecentNote(actor, id, noteId, db);
      const now = new Date();
      const outcome =
        dto.outcome === undefined ? note.outcome : dto.outcome || null;
      // Decided 17/12/2026 (owner, rule 10): a care entry changes its note and result only
      const result =
        note.result !== null && dto.result !== undefined ? dto.result : note.result;
      if (note.type === 'NOTE' && !dto.body)
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
      if (
        dto.body === note.note &&
        outcome === note.outcome &&
        result === note.result
      )
        return;
      await insertHistory(db, {
        tenantId: lead.tenantId,
        leadId: lead.id,
        field: 'noteEdited',
        oldValue: note.note,
        newValue: dto.body,
        note: note.outcome,
        changedBy: actor.id,
        changedAt: now,
      });
      await updateInteraction(
        db,
        { id: note.id, tenantId: lead.tenantId },
        { note: dto.body, editedAt: now, outcome, result },
      );
      await this.audit.record(
        {
          tenantId: lead.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'lead_note',
          entityId: note.id,
          meta: { leadId: lead.id },
        },
        db,
      );
    });
  }

  /**
   * NOTE-8: a plain note is deleted within 24 hours; a recorded contact counts in reports (NOTE-4).
   * Decided 17/12/2026 (owner, rule 10): a care entry goes only within 15 minutes, a mistake.
   */
  async deleteNote(actor: Actor, id: string, noteId: string): Promise<void> {
    const keys = await this.tenantDb.run(this.leadAccess.scopeOf(actor), async (db) => {
      const { lead, note } = await this.ownRecentNote(actor, id, noteId, db);
      const careMistake =
        note.result !== null &&
        Date.now() - note.createdAt.getTime() <= CARE_DELETE_MS;
      if (note.type !== 'NOTE' && !careMistake)
        throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.NoteNotEditable);
      await insertHistory(db, {
        tenantId: lead.tenantId,
        leadId: lead.id,
        field: 'noteDeleted',
        oldValue: note.note,
        changedBy: actor.id,
        changedAt: new Date(),
      });
      // Decided 17/12/2026: its images go with it
      const keys = await removeNoteImages(db, lead.tenantId, note.id);
      await deleteInteraction(db, { id: note.id, tenantId: lead.tenantId });
      await this.audit.record(
        {
          tenantId: lead.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'lead_note',
          entityId: note.id,
          meta: { leadId: lead.id, images: keys.length / 2 },
        },
        db,
      );
      return keys;
    });
    await this.images.forget(keys);
  }

  /**
   * Decided 30/12/2026 (owner): the note written while adding a lead takes images as any other.
   * They need the lead first, so its author puts them on it afterwards, while they may still edit it.
   */
  async addNoteImages(actor: Actor, id: string, noteId: string, imageIds: string[]): Promise<void> {
    await this.tenantDb.run(this.leadAccess.scopeOf(actor), async (db) => {
      const { lead, note } = await this.ownRecentNote(actor, id, noteId, db);
      const owned = { tenantId: lead.tenantId, leadId: lead.id, uploaderId: actor.id };
      const there = (await imagesOfLead(db, owned)).get(note.id)?.length ?? 0;
      if (there + new Set(imageIds).size > NOTE_IMAGE_RULES.perNote)
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
      const images = await this.images.attach(db, owned, note.id, imageIds);
      await this.audit.record(
        {
          tenantId: lead.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'lead_note',
          entityId: note.id,
          meta: { leadId: lead.id, images },
        },
        db,
      );
    });
  }

  async addNote(actor: Actor, id: string, body: string, imageIds?: string[]) {
    return this.tenantDb.run(this.leadAccess.scopeOf(actor), async (db) => {
      const lead = await this.leadAccess.requireAssignee(actor, id, db);
      const now = new Date();
      const note = await saveInteraction(db, {
        tenantId: lead.tenantId,
        leadId: lead.id,
        agentCode: actor.agentCode ?? lead.assignedAgentCode,
        type: 'NOTE',
        note: body,
        occurredAt: now,
        createdBy: actor.id,
        createdAt: now,
      });
      const owned = { tenantId: lead.tenantId, leadId: lead.id, uploaderId: actor.id };
      const images = await this.images.attach(db, owned, note.id, imageIds);
      await updateLead(
        db,
        { id: lead.id, tenantId: lead.tenantId },
        { updatedAt: now },
      );
      await this.audit.record(
        {
          tenantId: lead.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'lead_note',
          entityId: lead.id,
          ...(images > 0 && { meta: { images } }),
        },
        db,
      );
      return { id: note.id };
    });
  }

  /** NOTE-4 */
  async addActivity(actor: Actor, id: string, dto: AddLeadActivityDto) {
    const now = new Date();
    const occurredAt = dto.occurredAt ?? now;
    // NOTE-2: may be in the past, never in the future
    if (occurredAt.getTime() > now.getTime() + 60_000)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    return this.tenantDb.run(this.leadAccess.scopeOf(actor), async (db) => {
      const lead = await this.leadAccess.requireAssignee(actor, id, db);
      const { tenantId } = lead;
      const activity = await saveInteraction(db, {
        tenantId,
        leadId: lead.id,
        agentCode: actor.agentCode ?? lead.assignedAgentCode,
        type: dto.type,
        note: dto.note,
        outcome: dto.outcome ?? null,
        occurredAt,
        createdBy: actor.id,
        createdAt: now,
      });
      const owned = { tenantId, leadId: lead.id, uploaderId: actor.id };
      const images = await this.images.attach(db, owned, activity.id, dto.imageIds);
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
      await this.audit.record(
        {
          tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'lead_contact',
          entityId: lead.id,
          meta: { type: dto.type, ...(images > 0 && { images }) },
        },
        db,
      );
      // Decided 09/12/2026: the direct manager, the GA director and Admin hear of it
      await this.team.tell(actor, { kind: 'CONTACT' }, lead.id, db);
      return { id: activity.id };
    });
  }
}
