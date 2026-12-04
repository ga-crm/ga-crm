import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { isId } from '../../../common/pagination.js';
import type { Scope } from '../../../core/tenancy/scope.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import type { AuditEvent } from '../shared/audit.entities.js';
import type { ListAuditQueryDto } from './audit.dto.js';
import { USER_ENTITIES, toAuditLine } from './audit-event.view.js';
import { AuditPeopleService } from './audit-people.service.js';
import { auditPage } from './audit-viewer.queries.js';

/** AUD-5, UI-3: the GA's audit log screen. */
@Injectable()
export class AuditViewerService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly platformDb: PlatformDb,
    private readonly people: AuditPeopleService,
  ) {}

  /** AUD-5. Row-level security keeps every lookup inside the tenant. */
  async list(scope: Scope, query: ListAuditQueryDto) {
    return this.tenantDb.run(scope, async (db) => {
      // TEN-3: only this tenant's people, so DLVN staff and other GAs cannot be found this way
      const peopleIds =
        query.email || query.role
          ? await this.people
              .get()
              .matching(db, { email: query.email, role: query.role })
          : undefined;
      const [items, total] = await auditPage(
        db,
        scope.tenantId,
        query,
        peopleIds,
      );
      return { items: await this.withParticipants(db, items), total };
    });
  }

  /** UI-3: every line shows who acted, by name rather than by id. */
  private async withParticipants(db: EntityManager, events: AuditEvent[]) {
    const ids = new Set<string>();
    for (const event of events) {
      if (event.userId) ids.add(event.userId);
      if (
        event.entityId &&
        USER_ENTITIES.has(event.entity) &&
        isId(event.entityId)
      )
        ids.add(event.entityId);
    }
    // Row-level security: only this tenant's people come back
    const people = ids.size ? await this.people.get().byIds(db, [...ids]) : [];
    const byId = new Map(people.map((person) => [person.id, person]));
    const unknown = [...ids].filter((id) => !byId.has(id));
    const staff = new Set(
      unknown.length
        ? await this.platformDb.run('audit-names', (platform) =>
            this.people.get().staffIds(platform, unknown),
          )
        : [],
    );
    return events.map((event) => toAuditLine(event, byId, staff));
  }
}
