import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import type { QuickNoteDto, QuickNoteView } from './notebook.dto.js';
import {
  deleteNote,
  insertNote,
  lockedCount,
  ownNotes,
  type Owner,
  updateNote,
} from './notebook.queries.js';
import { NOTEBOOK_RULES, notebookFull } from './notebook.rules.js';

/**
 * Decided 18/12/2026 (owner): "Sổ tay của tôi". Anyone in a GA keeps quick notes that only they
 * read: another person's note, even the GA director's, looks missing (404). The audit records that a
 * note was written, changed or removed, never its text (AUD-4).
 */
@Injectable()
export class NotebookService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
  ) {}

  /** Platform staff belong to no GA and keep no notebook. */
  private ownerOf(actor: Actor): Owner {
    if (!actor.tenantId) throw forbidden();
    return { tenantId: actor.tenantId, userId: actor.id };
  }

  list(actor: Actor): Promise<{ items: QuickNoteView[] }> {
    const owner = this.ownerOf(actor);
    return this.tenantDb.run({ tenantId: owner.tenantId }, async (db) => ({
      items: await ownNotes(db, owner, NOTEBOOK_RULES.listed),
    }));
  }

  add(actor: Actor, dto: QuickNoteDto): Promise<{ id: string }> {
    const owner = this.ownerOf(actor);
    return this.tenantDb.run({ tenantId: owner.tenantId }, async (db) => {
      if (notebookFull(await lockedCount(db, owner)))
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.QuickNoteLimit);
      const id = await insertNote(db, owner, dto.body);
      await this.audit.record(
        {
          tenantId: owner.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'quick_note',
          entityId: id,
        },
        db,
      );
      return { id };
    });
  }

  async edit(actor: Actor, id: string, dto: QuickNoteDto): Promise<void> {
    const owner = this.ownerOf(actor);
    if (!isId(id)) throw notFound();
    await this.tenantDb.run({ tenantId: owner.tenantId }, async (db) => {
      if (!(await updateNote(db, owner, id, dto.body))) throw notFound();
      await this.audit.record(
        {
          tenantId: owner.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'quick_note',
          entityId: id,
        },
        db,
      );
    });
  }

  async remove(actor: Actor, id: string): Promise<void> {
    const owner = this.ownerOf(actor);
    if (!isId(id)) throw notFound();
    await this.tenantDb.run({ tenantId: owner.tenantId }, async (db) => {
      if (!(await deleteNote(db, owner, id))) throw notFound();
      await this.audit.record(
        {
          tenantId: owner.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'quick_note',
          entityId: id,
        },
        db,
      );
    });
  }
}
