import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import type { SuccessActivity } from '../shared/client.entities.js';
import type { ActivityPlan } from './activity-plan.rules.js';
import {
  activitiesWithIds,
  insertActivities,
  updateActivities,
} from './activity-import.queries.js';

/** Section 12.5: what 07_Activities of a Success file reads and writes (`success_activities`). */
@Injectable()
export class ActivityImportService {
  /** The stored activities the file names, for the plan to compare with. */
  existing(
    scope: Scope,
    activityIds: readonly string[],
    db: EntityManager,
  ): Promise<SuccessActivity[]> {
    return activitiesWithIds(db, scope.tenantId, activityIds);
  }

  /** IMP-3 step 5: writes planned activities inside the commit transaction. */
  async apply(
    activities: ActivityPlan['activities'],
    scope: Scope,
    importId: string,
    now: Date,
    db: EntityManager,
  ): Promise<void> {
    // Section 12.5: by the Success id; blank cells keep what is stored (IMP-5)
    const rows = activities.map(({ activityId, isNew, set }) => ({
      isNew,
      row: {
        ...set,
        activityId,
        startedAt: new Date(set.startedAt as string),
        ...(set.endedAt ? { endedAt: new Date(set.endedAt as string) } : {}),
        lastImportId: importId,
        lastSeenAt: now,
      },
    }));
    await insertActivities(
      db,
      rows
        .filter((item) => item.isNew)
        .map((item) => ({ tenantId: scope.tenantId, ...item.row })),
    );
    await updateActivities(
      db,
      scope.tenantId,
      rows.filter((item) => !item.isNew).map((item) => item.row),
    );
  }
}
