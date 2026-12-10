import { Injectable } from '@nestjs/common';
import { forbidden } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { runsGa } from '../../access/access.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { ClientAccess } from '../shared/client.access.js';
import { SuccessImportService } from '../success-import/success-import.service.js';

/**
 * Decided 11/12/2026 (owner): the GA director or Admin deletes a client for good, with every policy
 * that names the client as holder or main insured person, its applications, family links, notes,
 * comments and tasks. A linked lead keeps its own data and is unlinked. Before anything goes, the
 * page shows what would go (`impact`). Audited in the same transaction (AUD-3).
 */
@Injectable()
export class ClientRemovalService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly success: SuccessImportService,
    private readonly audit: AuditService,
  ) {}

  /** What deleting the client takes away, counted. */
  async impact(actor: Actor, clientId: string) {
    if (!runsGa(actor)) throw forbidden();
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      // TEN-3: a client of another GA, or one out of sight, looks missing
      await this.access.seenClient(actor, scope, clientId, db);
      const {
        total: _total,
        items: _items,
        ...counts
      } = await this.success.toDelete(
        scope,
        { ids: [clientId] },
        { page: 1, pageSize: 1 },
        db,
      );
      return counts;
    });
  }

  async remove(actor: Actor, clientId: string): Promise<void> {
    if (!runsGa(actor)) throw forbidden();
    const scope = this.access.scopeOf(actor);
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      await this.access.seenClient(actor, scope, clientId, db);
      const removed = await this.success.removeImport(scope, null, now, db, [
        clientId,
      ]);
      // AUD-4: counts only; the client's data is gone with it
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'client',
          entityId: clientId,
          meta: {
            policies: removed.policies,
            applications: removed.applications,
          },
        },
        db,
      );
    });
  }
}
