import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { Role } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { AssignmentAppliersService } from './assignment-appliers.service.js';
import {
  agentCodesOf,
  recordIdsOf,
  requestView,
  userIdsOf,
} from './assignment-request.view.js';
import { userNames } from '../../users/users.api.js';
import {
  decideRequest,
  lockRequest,
  requestRows,
} from './assignment-requests.queries.js';
import {
  decidedNotice,
  decides,
  statusOf,
} from './assignment-requests.rules.js';
import type {
  AssignmentStatus,
  NamedRecord,
  RequestRow,
} from './assignment-requests.types.js';

/**
 * Decided 27/11/2026: the GA director approves or refuses the assignments others ask for (Admin, a
 * line manager); approving applies them as if the director had assigned. The requester sees their
 * own requests and may withdraw one still waiting. The records are named, never their phones.
 */
@Injectable()
export class AssignmentsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly appliers: AssignmentAppliersService,
    private readonly agents: AgentsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  private scopeOf(actor: Actor): Scope {
    if (!actor.tenantId) throw forbidden();
    return { tenantId: actor.tenantId };
  }

  private isDirector(actor: Actor): boolean {
    return actor.roles.includes(Role.GAD);
  }

  /** The director sees every request of the GA; anyone else their own. Newest first. */
  async list(actor: Actor, status?: string) {
    const scope = this.scopeOf(actor);
    const wanted = statusOf(status);
    return this.tenantDb.run(scope, async (db) => {
      // Admin also sees every request for a supporter, which they answer
      const rows = await requestRows(db, scope, {
        ...(!this.isDirector(actor) && {
          requester: actor.id,
          orSupport: actor.roles.includes(Role.Admin),
        }),
        status: wanted,
      });
      return { items: await this.views(scope, rows, db) };
    });
  }

  /** What the page shows: who asked, the customers by name, to whom, and the answer. */
  private async views(scope: Scope, rows: RequestRow[], db: EntityManager) {
    const { leadIds, clientIds } = recordIdsOf(rows);
    const records = new Map<string, NamedRecord>();
    if (leadIds.length > 0)
      for (const lead of await this.appliers.names('LEAD')(db, scope, leadIds))
        records.set(lead.id, lead);
    if (clientIds.length > 0)
      for (const client of await this.appliers.names('CLIENT')(
        db,
        scope,
        clientIds,
      ))
        records.set(client.id, client);
    const users = new Map(
      (await userNames(db, scope.tenantId, userIdsOf(rows))).map((user) => [
        user.id,
        user.name,
      ]),
    );
    const agents = await this.agents.namesByCode(
      scope,
      agentCodesOf(rows, records),
      db,
    );
    return rows.map((row) => requestView(row, { records, users, agents }));
  }

  /** Locks a request still waiting; another GA's or a missing one looks the same (TEN-3). */
  private async pending(
    scope: Scope,
    id: string,
    db: EntityManager,
  ): Promise<RequestRow> {
    if (!isId(id)) throw notFound();
    const row = await lockRequest(db, scope, id);
    if (!row) throw notFound();
    if (row.status !== 'PENDING')
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.RequestDecided);
    return row;
  }

  private async decide(
    scope: Scope,
    actor: Actor,
    row: RequestRow,
    status: AssignmentStatus,
    note: string | null,
    db: EntityManager,
  ): Promise<void> {
    await decideRequest(db, scope, row.id, {
      status,
      decidedBy: actor.id,
      note,
    });
    await this.audit.record(
      {
        tenantId: scope.tenantId,
        userId: actor.id,
        action: AuditAction.Update,
        entity: 'assignment_request',
        entityId: row.id,
        meta: { status, kind: row.kind, count: row.recordIds.length },
      },
      db,
    );
    if (row.requestedBy !== actor.id)
      await this.notifications.notifyLater(
        scope,
        [row.requestedBy],
        decidedNotice(row, status),
        db,
      );
  }

  /**
   * The director approves: the assignment is applied as theirs (history, audit and the new
   * assignee's notice as for any assignment). A customer that has gone since makes it fail whole.
   * The lead and client modules apply it (AssignmentAppliersService).
   */
  async approve(actor: Actor, id: string, userId?: string) {
    const scope = this.scopeOf(actor);
    const row = await this.tenantDb.run(scope, (db) =>
      this.pending(scope, id, db),
    );
    if (!decides(actor, row.kind)) throw forbidden();
    // Decided 29/11/2026: a request for a supporter is answered by adding the one picked, which
    // also closes the request (and any other waiting for the same lead)
    if (row.kind === 'SUPPORT') {
      if (!userId || !isId(userId))
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput, {
          issues: [{ path: 'userId', message: 'required' }],
        });
      await this.appliers.addSupporter()(actor, row.recordIds[0], userId);
      return { assigned: 0 };
    }
    if (row.kind === 'LEAVE_SUPPORT') {
      await this.tenantDb.run(scope, async (db) => {
        const locked = await this.pending(scope, id, db);
        await this.appliers.leaveSupport()(
          actor,
          locked.recordIds[0],
          locked.requestedBy,
          db,
        );
        await this.decide(scope, actor, locked, 'APPROVED', null, db);
      });
      return { assigned: 0 };
    }
    const result = await this.appliers.assign(row.kind)(
      actor,
      row.recordIds,
      row.toAgentCode,
    );
    await this.tenantDb.run(scope, async (db) => {
      const locked = await this.pending(scope, id, db);
      await this.decide(scope, actor, locked, 'APPROVED', null, db);
    });
    return { assigned: result.assigned };
  }

  async reject(actor: Actor, id: string, note?: string) {
    const scope = this.scopeOf(actor);
    await this.tenantDb.run(scope, async (db) => {
      const row = await this.pending(scope, id, db);
      if (!decides(actor, row.kind)) throw forbidden();
      await this.decide(
        scope,
        actor,
        row,
        'REJECTED',
        note?.trim() || null,
        db,
      );
    });
  }

  /** The requester takes back a request still waiting. */
  async cancel(actor: Actor, id: string) {
    const scope = this.scopeOf(actor);
    await this.tenantDb.run(scope, async (db) => {
      const row = await this.pending(scope, id, db);
      if (row.requestedBy !== actor.id) throw notFound();
      await this.decide(scope, actor, row, 'CANCELLED', null, db);
    });
  }
}
