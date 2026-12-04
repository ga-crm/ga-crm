import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Permission } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { claimLease } from '../../../core/persistence/job-lock.js';
import { QueueService } from '../../../core/queue/queue.service.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import {
  TenantRegistryService,
  TenantSettingsService,
  inQuietHours,
  quietHoursOf,
} from '../../tenants/tenants.api.js';
import type { QuietHours } from '../../tenants/tenants.api.js';
import { TodayService } from '../../work/work.api.js';
import { providerOf } from '../adapters/ai-providers.constants.js';
import { AiConversationsService } from '../chat/ai-conversations.service.js';
import { TASK_PLAN } from '../chat/ai-router.rules.js';
import { AiTurnService } from '../chat/ai-turn.service.js';
import {
  policyAnniversaries,
  recentlyAssignedLeads,
} from '../crm-context/ai-candidates.queries.js';
import { AiSettingsService } from '../settings/ai-settings.service.js';
import { readsCrm } from '../shared/ai.access.js';
import { switchedOn } from './ai-automation.queries.js';
import { AUTOMATION_QUESTIONS, dueAutomations } from './ai-automation.rules.js';
import type { Switches } from './ai-automation.rules.js';

const TICK_MS = 60_000;
const LOCK = 'ai-automation';
/** A lead given within this window is greeted; enabling the switch does not replay old leads. */
const NEW_LEAD_WINDOW_MS = 2 * 3_600_000;
/** At most this many runs of one kind per person and round, so one round never runs away. */
const PER_ROUND = 5;
/** An automatic answer that takes longer is cut off (it is saved as far as it got). */
const RUN_TIMEOUT_MS = 120_000;

interface Run {
  kind: 'MORNING' | 'NEW_LEAD' | 'BIRTHDAY' | 'ANNIVERSARY' | 'WEEKLY';
  question: keyof typeof AUTOMATION_QUESTIONS;
  context: 'GENERAL' | 'LEAD' | 'CLIENT';
  ref?: string;
  /** For the notification: the lead or client it is about (named at read time, NTF-4). */
  data?: { leadId?: string; clientId?: string };
}

type Tiers = Awaited<ReturnType<AiSettingsService['chatSettings']>>['tiers'];

const vietnamDate = (at: Date) =>
  new Date(at.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

/**
 * Slice 7f (decided 30/11/2026, Q-M5, Q-M6): the assistant works on its own for people who switched
 * it on: a morning brief, a first message for a new lead, wishes for a client's birthday or policy
 * anniversary, and the week in review. Each run is an ordinary conversation of that person, made
 * with their own permissions (AI-5), so the assistant never writes CRM data: it drafts, the person
 * decides. A notification links to the conversation. Every run is claimed once (`notice_keys`), so
 * a second instance or a retry never repeats it. A BullMQ scheduler on the `ai` queue starts each
 * round in the worker process (section 8).
 */
@Injectable()
export class AiAutomationJob implements OnModuleInit {
  private readonly logger = new Logger(AiAutomationJob.name);
  private readonly owner = randomUUID();

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly platformDb: PlatformDb,
    private readonly tenantRegistry: TenantRegistryService,
    private readonly tenantSettings: TenantSettingsService,
    private readonly notifications: NotificationsService,
    private readonly settings: AiSettingsService,
    private readonly conversations: AiConversationsService,
    private readonly turns: AiTurnService,
    private readonly work: TodayService,
    private readonly queues: QueueService,
  ) {}

  /** Every minute, run by the worker only; tests call tick() with a fixed clock instead. */
  onModuleInit(): void {
    this.queues.schedule({
      queue: 'ai',
      name: LOCK,
      cron: '* * * * *',
      run: () => this.tick(),
    });
  }

  /** One round for every GA. Returns false when another instance holds the lease. */
  async tick(now = new Date()): Promise<boolean> {
    const leased = await this.platformDb.run('scheduler', (db) =>
      claimLease(db, {
        name: LOCK,
        owner: this.owner,
        until: new Date(now.getTime() + TICK_MS - 5_000),
        now,
      }),
    );
    if (!leased) return false;
    for (const tenantId of await this.tenantRegistry.activeIds())
      await this.round({ tenantId }, now).catch((error: unknown) =>
        this.logger.warn(`AI automation failed for a GA: ${String(error)}`),
      );
    return true;
  }

  private async round(scope: Scope, now: Date): Promise<void> {
    const ai = await this.settings.chatSettings(scope);
    if (!ai.enabled) return;
    const tenant = await this.tenantSettings.getSettings(scope);
    const quiet = quietHoursOf(
      (tenant.notifications as { quietHours?: unknown }).quietHours,
    );
    const rows = await this.tenantDb.run(scope, (db) =>
      switchedOn(db, scope.tenantId),
    );
    if (rows.length === 0) return;
    // NTF-5: only active people, rebuilt with their own permissions (SCOPE-2)
    const actors = await this.notifications.activeActors(scope, {
      ids: rows.map((row) => row.userId),
    });
    for (const actor of actors) {
      if (!actor.permissions.includes(Permission.AiUse) || !readsCrm(actor))
        continue;
      const on = rows.find((row) => row.userId === actor.id)!;
      const runs = await this.runsFor(scope, actor, on, now, quiet);
      if (runs.length === 0) continue;
      const fresh = await this.notifications.claim(
        scope,
        runs.map((item) => item.key),
      );
      for (const item of runs.filter((entry) => fresh.has(entry.key)))
        await this.run(scope, actor, item.run, ai.tiers).catch(
          (error: unknown) =>
            this.logger.warn(
              `AI automation ${item.run.kind} failed: ${String(error)}`,
            ),
        );
    }
  }

  /** What is due for one person in this round, each with the key that claims it once. */
  private async runsFor(
    scope: Scope,
    actor: Actor,
    on: Switches,
    now: Date,
    quiet: QuietHours,
  ): Promise<{ key: string; run: Run }[]> {
    const due = dueAutomations(now, quiet);
    const today = vietnamDate(now);
    const runs: { key: string; run: Run }[] = [];
    if (on.morning && due.morning)
      runs.push({
        key: `ai:morning:${actor.id}:${today}`,
        run: { kind: 'MORNING', question: 'morning', context: 'GENERAL' },
      });
    if (on.weekly && due.weekly)
      runs.push({
        key: `ai:weekly:${actor.id}:${today}`,
        run: { kind: 'WEEKLY', question: 'weekly', context: 'GENERAL' },
      });
    // NTF-3: a new lead is greeted as soon as the quiet hours allow
    if (on.newLead && !inQuietHours(now, quiet))
      runs.push(...(await this.newLeads(scope, actor, now)));
    if (on.care && due.care)
      runs.push(...(await this.care(scope, actor, today)));
    return runs;
  }

  /** Leads given to the person in the last two hours, newest first. */
  private async newLeads(scope: Scope, actor: Actor, now: Date) {
    if (!actor.agentCode) return [];
    const agentCode = actor.agentCode;
    const leads = await this.tenantDb.run(scope, (db) =>
      recentlyAssignedLeads(
        db,
        scope.tenantId,
        agentCode,
        new Date(now.getTime() - NEW_LEAD_WINDOW_MS),
        PER_ROUND,
      ),
    );
    return leads.map((lead) => ({
      key: `ai:new-lead:${actor.id}:${lead.id}:${lead.assignedAt.getTime()}`,
      run: {
        kind: 'NEW_LEAD' as const,
        question: 'newLead' as const,
        context: 'LEAD' as const,
        ref: lead.id,
        data: { leadId: lead.id },
      },
    }));
  }

  /** The person's clients with a birthday or a policy anniversary today. */
  private async care(scope: Scope, actor: Actor, today: string) {
    const runs: { key: string; run: Run }[] = [];
    const day = await this.work.today(actor);
    for (const client of day.care.birthdays
      .filter((item) => item.isToday)
      .slice(0, PER_ROUND))
      runs.push({
        key: `ai:birthday:${actor.id}:${client.clientId}:${today}`,
        run: {
          kind: 'BIRTHDAY',
          question: 'birthday',
          context: 'CLIENT',
          ref: client.clientId,
          data: { clientId: client.clientId },
        },
      });
    if (!actor.agentCode) return runs;
    const agentCode = actor.agentCode;
    const anniversaries = await this.tenantDb.run(scope, (db) =>
      policyAnniversaries(db, scope.tenantId, agentCode, today, PER_ROUND),
    );
    for (const policy of anniversaries)
      runs.push({
        key: `ai:anniversary:${actor.id}:${policy.clientId}:${today}`,
        run: {
          kind: 'ANNIVERSARY',
          question: 'anniversary',
          context: 'CLIENT',
          ref: policy.clientId,
          data: { clientId: policy.clientId },
        },
      });
    return runs;
  }

  /**
   * One run: a conversation of the person, the question asked as them, the answer saved, then a
   * notification that opens it. A model not cleared for CRM data does no CRM work (Q-M7).
   */
  private async run(
    scope: Scope,
    actor: Actor,
    run: Run,
    tiers: Tiers,
  ): Promise<void> {
    const question = AUTOMATION_QUESTIONS[run.question];
    const { provider } = tiers[TASK_PLAN[question.task].tier];
    if (providerOf(provider)?.crmData !== true) return;
    const { id } = await this.conversations.create(actor, {
      agentId: 'ASSISTANT',
      context: run.context,
      contextRef: run.ref,
    });
    const turn = await this.turns.prepare(
      actor,
      id,
      question.text,
      question.task,
    );
    let answered = false;
    for await (const event of this.turns.stream(
      actor,
      turn,
      AbortSignal.timeout(RUN_TIMEOUT_MS),
    ))
      if (event.event === 'done') answered = true;
    if (!answered) return;
    const page =
      run.context === 'LEAD'
        ? `/leads/${run.ref}`
        : run.context === 'CLIENT'
          ? `/clients/${run.ref}`
          : '/';
    await this.notifications.notify(scope, [actor.id], {
      type: 'AI_AUTOMATION',
      data: { kind: run.kind, ...run.data },
      link: `${page}?ai=${id}`,
    });
  }
}
