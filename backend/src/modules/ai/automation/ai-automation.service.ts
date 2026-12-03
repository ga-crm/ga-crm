import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode, forbidden } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { readsCrm } from '../shared/ai.access.js';
import type { AiAutomationsDto } from './ai-automation.dto.js';
import { saveSwitches, switchesOf } from './ai-automation.queries.js';
import { OFF } from './ai-automation.rules.js';
import type { Switches } from './ai-automation.rules.js';

/**
 * Slice 7f (decided 30/11/2026, Q-M5): the switches of the work the assistant does on its own.
 * The work itself runs in `AiAutomationJob`.
 */
@Injectable()
export class AiAutomationService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
  ) {}

  private scopeOf(actor: Actor): Scope {
    if (!actor.tenantId) throw forbidden();
    return { tenantId: actor.tenantId };
  }

  /** GET /ai/automations: the person's own switches. */
  async get(actor: Actor): Promise<Switches> {
    const scope = this.scopeOf(actor);
    const [row] = await this.tenantDb.run(scope, (db) =>
      switchesOf(db, scope.tenantId, actor.id),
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
      await saveSwitches(db, scope.tenantId, actor.id, dto);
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
}
