import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { TenantRegistryService } from '../registry/tenant-registry.service.js';
import { SeatCountService } from './seat-count.service.js';
import { limitsOf } from './plan-limits.rules.js';
import type { TenantLimits } from './plan-limits.rules.js';

/** Section 5.2: what the GA's plan allows (users, AI tokens a month, storage). */
@Injectable()
export class PlanLimitsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly registry: TenantRegistryService,
    private readonly seats: SeatCountService,
  ) {}

  /** Section 5.2: the plan's limits, none when unset. */
  async limits(scope: Scope, db?: EntityManager): Promise<TenantLimits> {
    return limitsOf(await this.registry.getById(scope, db));
  }

  /** USER-9: every account that is not archived takes a seat (counted by users). */
  async countSeats(scope: Scope, db?: EntityManager): Promise<number> {
    return this.tenantDb.run(
      scope,
      (tx) => this.seats.count(tx, scope.tenantId),
      db,
    );
  }

  /** Section 5.2: refuses a new seat once the plan's users are all taken (`409 plan_user_limit`). */
  async assertSeat(scope: Scope, db?: EntityManager): Promise<void> {
    const { maxUsers } = await this.limits(scope, db);
    if (maxUsers === null) return;
    if ((await this.countSeats(scope, db)) >= maxUsers)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PlanUserLimit);
  }
}
