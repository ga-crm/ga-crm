import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EntityManager } from 'typeorm';
import { generateToken, sha256 } from '../../../common/crypto.js';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import type { Env } from '../../../config/env.validation.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { actorOf } from '../../access/access.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { TenantSettingsService } from '../../tenants/tenants.api.js';
import { tasksBetween } from '../shared/task.queries.js';
import { TaskViewService } from '../shared/task-view.service.js';
import { workScope } from '../shared/work.access.js';
import { appointmentsBetween, leadNamesByIds } from '../../leads/leads.api.js';
import { activeUser } from '../../users/users.api.js';
import { addDays, dayStart } from '../shared/work.rules.js';
import type { CalendarQueryDto } from './calendar.dto.js';
import { calendarTokenOwner, saveCalendarToken } from './calendar.queries.js';
import { buildIcs } from './ics.util.js';

const DAY_MS = 86_400_000;
/** TASK-6: an appointment is shown as an hour. */
const APPOINTMENT_MINUTES = 60;
const TASK_MINUTES = 30;

/** TASK-6: the calendar on screen and the private ICS feed. */
@Injectable()
export class CalendarService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly platformDb: PlatformDb,
    private readonly taskViews: TaskViewService,
    private readonly tenantSettings: TenantSettingsService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** The person's tasks and appointments between two instants (TASK-6). */
  private async events(
    db: EntityManager,
    actor: Actor,
    scope: Scope,
    start: Date,
    end: Date,
  ) {
    const tasks = await tasksBetween(db, actor, scope.tenantId, start, end);
    const appointments = actor.agentCode
      ? await appointmentsBetween(
          db,
          scope.tenantId,
          actor.agentCode,
          start,
          end,
        )
      : [];
    return { tasks, appointments };
  }

  /** TASK-6: the month or week on screen. */
  async calendar(actor: Actor, query: CalendarQueryDto) {
    const scope = workScope(actor);
    const start = dayStart(query.from);
    const end = dayStart(addDays(query.to, 1));
    if (end <= start || end.getTime() - start.getTime() > 62 * DAY_MS)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput, {
        issues: [{ path: 'to', message: 'range' }],
      });
    return this.tenantDb.run(scope, async (db) => {
      const { tasks, appointments } = await this.events(
        db,
        actor,
        scope,
        start,
        end,
      );
      return {
        tasks: await this.taskViews.views(actor, scope, tasks, db),
        appointments: appointments.map((lead) => ({
          leadId: lead.id,
          fullName: lead.fullName,
          at: lead.nextActionAt,
        })),
      };
    });
  }

  /**
   * TASK-6: a new private feed link; the old one stops working. Only the token's hash is stored, and
   * the link is shown once.
   */
  async newCalendarToken(actor: Actor): Promise<{ url: string }> {
    const scope = workScope(actor);
    const token = generateToken();
    await this.tenantDb.run(scope, async (db) => {
      await saveCalendarToken(db, scope.tenantId, actor.id, sha256(token));
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'calendar_feed',
          entityId: actor.id,
        },
        db,
      );
    });
    return {
      url: `${this.config.get('APP_URL', { infer: true })}/api/v1/calendar.ics?token=${token}`,
    };
  }

  /**
   * TASK-6: the feed itself, read by calendar apps that cannot sign in. The token alone identifies
   * the person, like an invitation link, so only that lookup crosses GAs (TEN-6); the rest runs in
   * the person's GA. The person must still be active, and the feed carries titles and lead names
   * only (no phone numbers).
   */
  async ics(token: string | undefined): Promise<string> {
    if (!token || token.length > 200) throw notFound();
    // TENANT-3: a suspended GA serves nothing, including links saved in calendar apps before it was
    const found = await this.platformDb.run('calendar-feed', (db) =>
      calendarTokenOwner(db, sha256(token)),
    );
    if (!found) throw notFound();
    const scope: Scope = { tenantId: found.tenantId };
    const now = new Date();
    const app = this.config.get('APP_URL', { infer: true });
    return this.tenantDb.run(scope, async (db) => {
      const user = await activeUser(db, scope.tenantId, found.userId);
      if (!user) throw notFound();
      const { grants } = await this.tenantSettings.getSettings(scope, db);
      const actor = actorOf({ ...user, tenantId: scope.tenantId }, grants);
      const { tasks, appointments } = await this.events(
        db,
        actor,
        scope,
        new Date(now.getTime() - 30 * DAY_MS),
        new Date(now.getTime() + 180 * DAY_MS),
      );
      const leadIds = [...new Set(tasks.flatMap((task) => task.leadId ?? []))];
      const leadNameOf = new Map(
        (leadIds.length
          ? await leadNamesByIds(db, scope.tenantId, leadIds)
          : []
        ).map((lead) => [lead.id, lead.fullName]),
      );
      return buildIcs(
        `GA CRM - ${user.name}`,
        [
          ...tasks
            .filter((task) => task.status === 'OPEN')
            .map((task) => ({
              uid: `task-${task.id}@gacrm`,
              title: task.title,
              start: task.dueAt,
              minutes: TASK_MINUTES,
              description: task.leadId
                ? leadNameOf.get(task.leadId)
                : undefined,
              url: task.leadId ? `${app}/leads/${task.leadId}` : undefined,
            })),
          ...appointments.map((lead) => ({
            uid: `appointment-${lead.id}@gacrm`,
            title: lead.fullName,
            start: lead.nextActionAt,
            minutes: APPOINTMENT_MINUTES,
            url: `${app}/leads/${lead.id}`,
          })),
        ],
        now,
      );
    });
  }
}
