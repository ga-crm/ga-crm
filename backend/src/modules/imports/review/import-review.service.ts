import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import { Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { SessionsService } from '../../auth/auth.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { activeUserIdsWithRoles } from '../../users/users.api.js';
import { ImportHistoryService } from '../sessions/import-history.service.js';
import { owned, permissionFor, scopeOf } from '../shared/import.access.js';
import { ImportStatus } from '../shared/import.entities.js';
import type { Import } from '../shared/import.entities.js';
import {
  deleteStagedRows,
  lockedImport,
  updateImport,
} from '../shared/import.queries.js';
import { ImportCommitService } from '../commit/import-commit.service.js';

/** What happened to a file, as the notification about it says. */
export type ReviewEvent =
  'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'REVERTED' | 'REVERTED_PART';

/**
 * Decided 11/12/2026 (owner): a lead or client file a staff member checked is sent to the GA
 * director and Admin (`imports.review`), who write it or send it back with a note the uploader
 * follows. Nothing is written before the approval (IMP-2), and the approval writes the file as its
 * uploader, so an agent's leads still go to that agent (IMP-26).
 */
@Injectable()
export class ImportReviewService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly commits: ImportCommitService,
    private readonly sessions: SessionsService,
    private readonly history: ImportHistoryService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** The uploader sends a checked file; the GA director and Admin are told. */
  async submit(actor: Actor, id: string) {
    const scope = scopeOf(actor);
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      const found = await owned(actor, id, db, true);
      if (!actor.permissions.includes(permissionFor(found.kind)))
        throw forbidden();
      if (found.status !== ImportStatus.Validated)
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.ImportNotValidated,
        );
      await updateImport(db, scope.tenantId, found.id, {
        status: ImportStatus.PendingReview,
        submittedAt: now,
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: null,
      });
      await this.record(actor, found, 'SUBMITTED', null, db);
      const reviewers = await activeUserIdsWithRoles(
        db,
        scope.tenantId,
        actor.id,
        [Role.GAD, Role.Admin],
      );
      await this.tell(
        scope,
        reviewers.map((user) => user.id),
        actor,
        found,
        'SUBMITTED',
        db,
      );
    });
    return this.history.detail(actor, id);
  }

  /** The GA director or Admin writes the file, as its uploader. */
  async approve(actor: Actor, id: string) {
    const scope = scopeOf(actor);
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      const found = await this.pending(scope, id, db);
      const uploader = await this.uploaderOf(scope, found);
      await updateImport(db, scope.tenantId, found.id, {
        reviewedBy: actor.id,
        reviewedAt: now,
        reviewNote: null,
      });
      await this.record(actor, found, 'APPROVED', null, db);
      await this.commits.write(uploader, found, now, db);
      await this.tell(scope, [found.userId], actor, found, 'APPROVED', db);
    });
    return this.history.detail(actor, id);
  }

  /** The GA director or Admin sends the file back with a note; nothing is written. */
  async reject(actor: Actor, id: string, note: string) {
    const scope = scopeOf(actor);
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      const found = await this.pending(scope, id, db);
      await updateImport(db, scope.tenantId, found.id, {
        status: ImportStatus.Rejected,
        reviewedBy: actor.id,
        reviewedAt: now,
        reviewNote: note,
      });
      // Section 18.6: staging is cleared once an import is closed
      await deleteStagedRows(db, scope.tenantId, found.id);
      await this.record(actor, found, 'REJECTED', note, db);
      await this.tell(scope, [found.userId], actor, found, 'REJECTED', db);
    });
    return this.history.detail(actor, id);
  }

  /** Section 8.2: the uploader, who must still be able to act and to import this kind. */
  async uploaderOf(scope: Scope, found: Import): Promise<Actor> {
    const uploader = await this.sessions.loadActor(found.userId);
    if (
      !uploader ||
      uploader.tenantId !== scope.tenantId ||
      !uploader.permissions.includes(permissionFor(found.kind))
    )
      throw new ApiException(
        HttpStatus.CONFLICT,
        ErrorCode.ImportUploaderInactive,
      );
    return uploader;
  }

  /** A file waiting for review, locked so two reviewers cannot decide it at once. */
  async pending(scope: Scope, id: string, db: EntityManager): Promise<Import> {
    if (!isId(id)) throw notFound();
    const found = await lockedImport(db, scope.tenantId, id);
    if (!found) throw notFound();
    if (found.status !== ImportStatus.PendingReview)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ImportNotPending);
    return found;
  }

  /** AUD-3, in the same transaction. The note is the reviewer's own words, never a secret (AUD-4). */
  record(
    actor: Actor,
    found: Import,
    event: ReviewEvent,
    note: string | null,
    db: EntityManager,
  ): Promise<void> {
    return this.audit.record(
      {
        tenantId: found.tenantId,
        userId: actor.id,
        action: AuditAction.Update,
        entity: 'import',
        entityId: found.id,
        meta: {
          review: event,
          fileName: found.fileName,
          kind: found.kind,
          uploaderId: found.userId,
          ...(note && { note }),
        },
      },
      db,
    );
  }

  /** NTF-2: who did it and to which file; the note shows on the import's page. */
  tell(
    scope: Scope,
    userIds: string[],
    actor: Actor,
    found: Import,
    event: ReviewEvent,
    db: EntityManager,
  ): Promise<void> {
    return this.notifications.notifyLater(
      scope,
      userIds,
      {
        type: 'IMPORT_REVIEW',
        // NTF-4: the actor's name is read when the notice is shown
        data: { kind: event, userId: actor.id, fileName: found.fileName },
        link: `/imports/${found.id}`,
      },
      db,
    );
  }
}
