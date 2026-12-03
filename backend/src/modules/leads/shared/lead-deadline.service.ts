import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { TenantSettingsService } from '../../tenants/tenants.api.js';
import { deadlineMs } from './lead.rules.js';

/** LEAD-29: the GA's contact deadline (section 5.2), which assignment, lists and imports use. */
@Injectable()
export class LeadDeadlineService {
  constructor(private readonly tenantSettings: TenantSettingsService) {}

  /** The deadline as hours and milliseconds. */
  async deadline(scope: Scope, db?: EntityManager) {
    const { contactDeadlineHours: hours } = await this.tenantSettings.leadRules(
      scope,
      db,
    );
    return { hours, ms: deadlineMs(hours) };
  }

  /** LEAD-29, for the reminder rounds. */
  async contactDeadlineMs(scope: Scope): Promise<number> {
    return (await this.deadline(scope)).ms;
  }
}
