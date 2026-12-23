import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Scope } from '../../../common/rbac.js';
import { claimLease } from '../../../core/persistence/job-lock.js';
import { QueueService } from '../../../core/queue/queue.service.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import {
  TenantRegistryService,
  TenantSettingsService,
  morningRoundDue,
  quietHoursOf,
} from '../../tenants/tenants.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { LeadReleaseService } from '../../leads/leads.api.js';
import { vietnamDay } from '../shared/work.rules.js';
import { CareSignalsService } from './care-signals.service.js';
import { LeadRemindersService } from './lead-reminders.service.js';
import { TaskRemindersService } from './task-reminders.service.js';

const TICK_MS = 60_000;
const LOCK = 'reminders';

/**
 * TASK-7, SIG-2 and the timed events of NTF-2. Every minute: tasks coming due, appointments in 15
 * minutes, leads close to their contact deadline. Once a day, when the GA's quiet hours end: overdue
 * tasks, the line's overdue leads for managers, new care signals and idle leads back to the pool.
 * The care signals stay here rather than on a nightly `signals` queue because they are told in
 * this morning round, at each GA's own hour (decided 11/11/2026); the lead bin is emptied nightly
 * on `maintenance` (leads/removal/lead-purge.job.ts, G7 stage 5). A BullMQ scheduler on the
 * `reminders` queue starts each round in the worker process (section 8); the lease in `job_locks`
 * stays so two rounds never start within the same minute (a second worker, or the API of the
 * previous release during a deploy). `notice_keys` makes each reminder go out once.
 */
@Injectable()
export class RemindersJob implements OnModuleInit {
  private readonly owner = randomUUID();

  constructor(
    private readonly platformDb: PlatformDb,
    private readonly leadReleases: LeadReleaseService,
    private readonly tenantRegistry: TenantRegistryService,
    private readonly tenantSettings: TenantSettingsService,
    private readonly notifications: NotificationsService,
    private readonly taskReminders: TaskRemindersService,
    private readonly leadReminders: LeadRemindersService,
    private readonly careSignals: CareSignalsService,
    private readonly queues: QueueService,
  ) {}

  /** Every minute, run by the worker only; tests call tick() with a fixed clock instead. */
  onModuleInit(): void {
    this.queues.schedule({
      queue: 'reminders',
      name: LOCK,
      cron: '* * * * *',
      run: () => this.tick(),
    });
  }

  /** One round for every GA. Returns false when another instance holds the lease. */
  async tick(now = new Date()): Promise<boolean> {
    if (!(await this.lease(now))) return false;
    for (const tenantId of await this.tenantRegistry.activeIds()) {
      const scope: Scope = { tenantId };
      await this.minute(scope, now);
      await this.morning(scope, now);
    }
    return true;
  }

  /** Takes the lease when it is free or already ours; the row lock settles two instances racing. */
  private lease(now: Date): Promise<boolean> {
    return this.platformDb.run('scheduler', (db) =>
      claimLease(db, {
        name: LOCK,
        owner: this.owner,
        until: new Date(now.getTime() + TICK_MS - 5_000),
        now,
      }),
    );
  }

  private async minute(scope: Scope, now: Date): Promise<void> {
    await this.taskReminders.dueTasks(scope, now);
    await this.leadReminders.appointments(scope, now);
    await this.leadReminders.deadlines(scope, now);
  }

  /** Once a day per GA, as soon as its quiet hours end (NTF-3). */
  private async morning(scope: Scope, now: Date): Promise<void> {
    const settings = await this.tenantSettings.getSettings(scope);
    const quiet = quietHoursOf(
      (settings.notifications as { quietHours?: unknown }).quietHours,
    );
    if (!morningRoundDue(now, quiet)) return;
    const today = vietnamDay(now);
    const claimed = await this.notifications.claim(scope, [`morning:${today}`]);
    if (claimed.size === 0) return;
    await this.taskReminders.overdueTasks(scope, today);
    await this.leadReminders.teamOverdue(scope, settings.grants, now);
    // Decided 22/12/2026 (owner): leads past the care cadence of their care result
    await this.leadReminders.careDue(scope, settings.grants, now);
    // Decided 22/12/2026 (owner): and those past their promised day with no care logged since
    await this.leadReminders.nextMissed(scope, settings.grants, now);
    await this.careSignals.careSignals(scope, today);
    // Decided 27/11/2026: leads left without care go back to the GA's pool
    await this.leadReleases.releaseIdle(scope, now);
    // Decided 20/12/2026 (owner): and every "Chốt xịt" lead still held, whatever marked it
    await this.leadReleases.releaseDropped(scope, now);
  }
}
