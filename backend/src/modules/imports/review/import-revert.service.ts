import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { seesEveryContact } from '../../access/access.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { SuccessImportService } from '../../clients/clients.api.js';
import {
  deleteImportedLeads,
  importedLeadsPage,
  maskPhone,
  TaskStoreService,
} from '../../leads/leads.api.js';
import { ImportHistoryService } from '../sessions/import-history.service.js';
import { scopeOf } from '../shared/import.access.js';
import { ImportStatus } from '../shared/import.entities.js';
import type { Import } from '../shared/import.entities.js';
import { lockedImport, updateImport } from '../shared/import.queries.js';
import { revertible } from '../shared/import-review.rules.js';
import { ImportReviewService } from './import-review.service.js';

/**
 * Decided 11/12/2026 (owner): a written lead or client file that was wrong is taken out by the GA
 * director or Admin (`imports.review`): what it created is deleted for good, with a note the
 * uploader follows to send the file again. Records it only updated, and every other import, are
 * kept. Audited in the same transaction (AUD-3).
 */
@Injectable()
export class ImportRevertService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly success: SuccessImportService,
    private readonly reviews: ImportReviewService,
    private readonly history: ImportHistoryService,
    private readonly audit: AuditService,
    private readonly tasks: TaskStoreService,
  ) {}

  /**
   * Decided 11/12/2026 (owner): what deleting takes away, shown before anyone deletes: the leads
   * or clients the file created, what hangs on each, and the totals of the whole file.
   */
  async created(
    actor: Actor,
    id: string,
    page: { page: number; pageSize: number },
  ) {
    const scope = scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const found = await this.written(scope, id, db);
      const at = found.committedAt as Date;
      if (found.kind === 'LEADS') {
        const leads = await importedLeadsPage(
          db,
          scope.tenantId,
          { at, by: found.userId },
          page,
        );
        const tasks = await this.tasks
          .get()
          .taskCounts(db, scope.tenantId, 'lead', leads.ids);
        // CLAUDE.md rule 3: the phone only for the GA director
        const sees = seesEveryContact(actor);
        return {
          kind: 'LEADS' as const,
          ...page,
          total: leads.total,
          summary: {
            records: leads.total,
            notes: leads.notes,
            tasks: [...tasks.values()].reduce((sum, n) => sum + n, 0),
            comments: leads.comments,
          },
          items: leads.items.map((lead) => ({
            id: lead.id,
            name: lead.full_name,
            code: sees ? lead.phone : maskPhone(lead.phone),
            agentCode: lead.assigned_agent_code,
            notes: lead.notes,
            tasks: tasks.get(lead.id) ?? 0,
            comments: lead.comments,
          })),
        };
      }
      const clients = await this.success.toDelete(scope, { at }, page, db);
      return {
        kind: 'CLIENTS' as const,
        ...page,
        total: clients.total,
        summary: {
          records: clients.total,
          policies: clients.policies,
          applications: clients.applications,
          notes: clients.notes,
          tasks: clients.tasks,
          leads: clients.leads,
        },
        items: clients.items.map((client) => ({
          id: client.id,
          name: client.name,
          code: client.success_code,
          policies: client.policies,
          applications: client.applications,
          notes: client.notes,
          tasks: client.tasks,
          leads: client.leads,
        })),
      };
    });
  }

  /** The whole file, or only the leads or clients chosen (`ids`), which keeps the file written. */
  async revert(actor: Actor, id: string, note: string, ids?: string[]) {
    const scope = scopeOf(actor);
    const now = new Date();
    const part = !!ids?.length;
    await this.tenantDb.run(scope, async (db) => {
      const found = await this.written(scope, id, db);
      const at = found.committedAt as Date;
      const removed =
        found.kind === 'LEADS'
          ? {
              leads: (
                await deleteImportedLeads(
                  db,
                  scope.tenantId,
                  { at, by: found.userId },
                  part ? ids : undefined,
                )
              ).length,
            }
          : await this.success.removeImport(
              scope,
              at,
              now,
              db,
              part ? ids : undefined,
            );
      await updateImport(db, scope.tenantId, found.id, {
        ...(!part && { status: ImportStatus.Reverted }),
        revertedBy: actor.id,
        revertedAt: now,
        revertNote: note,
      });
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'import',
          entityId: found.id,
          meta: {
            review: part ? 'REVERTED_PART' : 'REVERTED',
            fileName: found.fileName,
            kind: found.kind,
            uploaderId: found.userId,
            ...removed,
            note,
          },
        },
        db,
      );
      await this.reviews.tell(
        scope,
        [found.userId],
        actor,
        found,
        part ? 'REVERTED_PART' : 'REVERTED',
        db,
      );
    });
    return this.history.detail(actor, id);
  }

  /** A written lead or client file of this GA, locked. */
  private async written(
    scope: Scope,
    id: string,
    db: EntityManager,
  ): Promise<Import> {
    if (!isId(id)) throw notFound();
    const found = await lockedImport(db, scope.tenantId, id);
    if (!found) throw notFound();
    if (!revertible(found) || !found.committedAt)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ImportNotCommitted);
    return found;
  }
}
