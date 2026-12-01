import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { ApiException, ErrorCode, forbidden } from '../../common/errors.js';
import { Permission } from '../../common/rbac.js';
import type { Actor, Scope } from '../../common/rbac.js';
import type { Env } from '../../config/env.validation.js';
import { rowsOf } from '../../core/persistence/sql.js';
import { PlatformDb } from '../../core/tenancy/platform-db.js';
import { TenantDb } from '../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  inQuietHours,
  quietHoursOf,
} from '../notifications/notification-rules.js';
import { TenantsService } from '../tenants/tenants.service.js';
import { WorkService } from '../work/work.service.js';
import { AUTOMATION_QUESTIONS, dueAutomations } from './ai-automation-rules.js';
import { AiChatService } from './ai-chat.service.js';
import { readsCrm } from './ai-crm-tools.js';
import { providerOf } from './ai-providers.js';
import { TASK_PLAN } from './ai-router.js';
import { AiSettingsService } from './ai-settings.service.js';
import type { AiAutomationsDto } from './ai.dto.js';

const TICK_MS = 60_000;
const LOCK = 'ai-automation';
/** A lead given within this window is greeted; enabling the switch does not replay old leads. */
const NEW_LEAD_WINDOW_MS = 2 * 3_600_000;
/** At most this many runs of one kind per person and round, so one round never runs away. */
const PER_ROUND = 5;
/** An automatic answer that takes longer is cut off (it is saved as far as it got). */
const RUN_TIMEOUT_MS = 120_000;

export interface Switches {
  morning: boolean;
  newLead: boolean;
  care: boolean;
  weekly: boolean;
}

const OFF: Switches = {
  morning: false,
  newLead: false,
  care: false,
  weekly: false,
};

interface Run {
  kind: 'MORNING' | 'NEW_LEAD' | 'BIRTHDAY' | 'ANNIVERSARY' | 'WEEKLY';
  question: keyof typeof AUTOMATION_QUESTIONS;
  context: 'GENERAL' | 'LEAD' | 'CLIENT';
  ref?: string;
  /** For the notification: the lead or client it is about (named at read time, NTF-4). */
  data?: { leadId?: string; clientId?: string };
}

const vietnamDate = (at: Date) =>
  new Date(at.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

/**
 * Slice 7f (decided 30/11/2026, Q-M5, Q-M6): the assistant works on its own for people who switched
 * it on: a morning brief, a first message for a new lead, wishes for a client's birthday or policy
 * anniversary, and the week in review. Each run is an ordinary conversation of that person, made
 * with their own permissions (AI-5), so the assistant never writes CRM data: it drafts, the person
 * decides. A notification links to the conversation. Every run is claimed once (`notice_keys`), so
 * a second instance or a retry never repeats it.
 */
@Injectable()
export class AiAutomationService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(AiAutomationService.name);
  private readonly owner = randomUUID();
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly platformDb: PlatformDb,
    private readonly audit: AuditService,
    private readonly tenants: TenantsService,
    private readonly notifications: NotificationsService,
    private readonly settings: AiSettingsService,
    private readonly chat: AiChatService,
    private readonly work: WorkService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call tick() with a fixed clock instead
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.timer = setInterval(() => {
      this.tick().catch((error: unknown) =>
        this.logger.error(`AI automation round failed: ${String(error)}`),
      );
    }, TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private scopeOf(actor: Actor): Scope {
    if (!actor.tenantId) throw forbidden();
    return { tenantId: actor.tenantId };
  }

  /** GET /ai/automations: the person's own switches. */
  async get(actor: Actor): Promise<Switches> {
    const scope = this.scopeOf(actor);
    const [row] = await this.tenantDb.run(scope, (db) =>
      rowsOf<Switches>(
        db,
        `SELECT morning, new_lead AS "newLead", care, weekly FROM ai_automations
          WHERE tenant_id = $1 AND user_id = $2`,
        [scope.tenantId, actor.id],
      ),
    );
    return row ?? OFF;
  }

  /** PUT /ai/automations: only the switches sent change; audited. */
  async set(actor: Actor, dto: AiAutomationsDto): Promise<void> {
    const scope = this.scopeOf(actor);
    // Decided 30/11/2026: the administrator's assistant reads no CRM data, so has nothing to do
    if (!readsCrm(actor))
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.AiAgentUnavailable,
      );
    await this.tenantDb.run(scope, async (db) => {
      await db.query(
        `INSERT INTO ai_automations (tenant_id, user_id, morning, new_lead, care, weekly)
         VALUES ($1, $2, coalesce($3, false), coalesce($4, false), coalesce($5, false), coalesce($6, false))
         ON CONFLICT (tenant_id, user_id) DO UPDATE
           SET morning = coalesce($3, ai_automations.morning),
               new_lead = coalesce($4, ai_automations.new_lead),
               care = coalesce($5, ai_automations.care),
               weekly = coalesce($6, ai_automations.weekly)`,
        [
          scope.tenantId,
          actor.id,
          dto.morning ?? null,
          dto.newLead ?? null,
          dto.care ?? null,
          dto.weekly ?? null,
        ],
      );
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'ai_automations',
          meta: {
            morning: dto.morning,
            newLead: dto.newLead,
            care: dto.care,
            weekly: dto.weekly,
          },
        },
        db,
      );
    });
  }

  /** One round for every GA. Returns false when another instance holds the lease. */
  async tick(now = new Date()): Promise<boolean> {
    if (!(await this.lease(now))) return false;
    for (const tenantId of await this.tenants.activeIds())
      await this.round({ tenantId }, now).catch((error: unknown) =>
        this.logger.warn(`AI automation failed for a GA: ${String(error)}`),
      );
    return true;
  }

  private async lease(now: Date): Promise<boolean> {
    const rows = await this.platformDb.run('scheduler', (db) =>
      rowsOf<{ name: string }>(
        db,
        `INSERT INTO job_locks (name, owner, until) VALUES ($1, $2, $3)
         ON CONFLICT (name) DO UPDATE SET owner = EXCLUDED.owner, until = EXCLUDED.until
           WHERE job_locks.until <= $4 OR job_locks.owner = $2
         RETURNING name`,
        [LOCK, this.owner, new Date(now.getTime() + TICK_MS - 5_000), now],
      ),
    );
    return rows.length > 0;
  }

  private async round(scope: Scope, now: Date): Promise<void> {
    const ai = await this.settings.chatSettings(scope);
    if (!ai.enabled) return;
    const tenant = await this.tenants.getSettings(scope);
    const quiet = quietHoursOf(
      (tenant.notifications as { quietHours?: unknown }).quietHours,
    );
    const due = dueAutomations(now, quiet);
    const rows = await this.tenantDb.run(scope, (db) =>
      rowsOf<Switches & { userId: string }>(
        db,
        `SELECT user_id AS "userId", morning, new_lead AS "newLead", care, weekly
           FROM ai_automations
          WHERE tenant_id = $1 AND (morning OR new_lead OR care OR weekly)`,
        [scope.tenantId],
      ),
    );
    if (rows.length === 0) return;
    // NTF-5: only active people, rebuilt with their own permissions (SCOPE-2)
    const actors = await this.notifications.activeActors(scope, {
      ids: rows.map((row) => row.userId),
    });
    const today = vietnamDate(now);
    for (const actor of actors) {
      if (!actor.permissions.includes(Permission.AiUse) || !readsCrm(actor))
        continue;
      const on = rows.find((row) => row.userId === actor.id)!;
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
      if (on.care && due.care) runs.push(...(await this.care(scope, actor, today)));
      if (runs.length === 0) continue;
      const fresh = await this.notifications.claim(
        scope,
        runs.map((item) => item.key),
      );
      for (const item of runs.filter((entry) => fresh.has(entry.key)))
        await this.run(scope, actor, item.run, ai.tiers).catch((error: unknown) =>
          this.logger.warn(`AI automation ${item.run.kind} failed: ${String(error)}`),
        );
    }
  }

  /** Leads given to the person in the last two hours, newest first. */
  private async newLeads(scope: Scope, actor: Actor, now: Date) {
    if (!actor.agentCode) return [];
    const leads = await this.tenantDb.run(scope, (db) =>
      rowsOf<{ id: string; assignedAt: Date }>(
        db,
        `SELECT id, assigned_at AS "assignedAt" FROM leads
          WHERE tenant_id = $1 AND assigned_agent_code = $2 AND assigned_at >= $3
            AND deleted_at IS NULL AND erased_at IS NULL
          ORDER BY assigned_at DESC LIMIT ${PER_ROUND}`,
        [
          scope.tenantId,
          actor.agentCode,
          new Date(now.getTime() - NEW_LEAD_WINDOW_MS),
        ],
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
    const anniversaries = await this.tenantDb.run(scope, (db) =>
      rowsOf<{ clientId: string }>(
        db,
        `SELECT DISTINCT holder_client_id AS "clientId" FROM policies
          WHERE tenant_id = $1 AND current_agent_codes @> ARRAY[$2]::text[]
            AND holder_client_id IS NOT NULL
            AND to_char(effective_date, 'MM-DD') = $3 AND effective_date < $4::date
          LIMIT ${PER_ROUND}`,
        [scope.tenantId, actor.agentCode, today.slice(5), today],
      ),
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
    tiers: Awaited<ReturnType<AiSettingsService['chatSettings']>>['tiers'],
  ): Promise<void> {
    const question = AUTOMATION_QUESTIONS[run.question];
    const { provider } = tiers[TASK_PLAN[question.task].tier];
    if (providerOf(provider)?.crmData !== true) return;
    const { id } = await this.chat.create(actor, {
      agentId: 'ASSISTANT',
      context: run.context,
      contextRef: run.ref,
    });
    const turn = await this.chat.prepare(actor, id, question.text, question.task);
    let answered = false;
    for await (const event of this.chat.stream(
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
