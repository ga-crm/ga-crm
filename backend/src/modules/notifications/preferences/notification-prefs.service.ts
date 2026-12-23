import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { notificationScope } from '../shared/notification.access.js';
import { NotificationUsersService } from '../shared/notification-users.service.js';
import { typesFor } from '../shared/notice-roles.rules.js';
import { wantsInApp } from '../shared/notification.rules.js';
import type { NotificationPrefDto } from './notification-prefs.dto.js';

/** NTF-3: which events a person receives, per channel. */
@Injectable()
export class NotificationPrefsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly users: NotificationUsersService,
  ) {}

  /** NTF-3: the events this person's role is told of (decided 23/12/2026). */
  async prefs(actor: Actor) {
    const scope = notificationScope(actor);
    const [user] = await this.tenantDb.run(scope, (db) =>
      this.users.get().prefsOf(db, scope.tenantId, actor.id, false),
    );
    return {
      items: typesFor(actor.roles).map((type) => ({
        type,
        inApp: wantsInApp(user?.notification_prefs ?? undefined, type),
      })),
    };
  }

  /** NTF-3: only what is sent changes. Audited like any change to one's account. */
  async setPrefs(actor: Actor, items: NotificationPrefDto[]): Promise<void> {
    const scope = notificationScope(actor);
    if (items.length === 0) return;
    await this.tenantDb.run(scope, async (db) => {
      // Locked, so two saves of the settings screen cannot lose each other's changes
      const [user] = await this.users
        .get()
        .prefsOf(db, scope.tenantId, actor.id, true);
      const prefs: Record<string, { inApp?: boolean }> = {
        ...user?.notification_prefs,
      };
      for (const item of items)
        prefs[item.type] = { ...prefs[item.type], inApp: item.inApp };
      await this.users
        .get()
        .writePrefs(db, scope.tenantId, actor.id, prefs);
      await this.audit.record(
        {
          tenantId: actor.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'user',
          entityId: actor.id,
          meta: {
            fields: ['notificationPrefs'],
            off: items.filter((item) => !item.inApp).map((item) => item.type),
          },
        },
        db,
      );
    });
  }
}
