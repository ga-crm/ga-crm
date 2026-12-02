import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';

export type ReassignListener = (
  scope: Scope,
  leadIds: string[],
  now: Date,
  db: EntityManager,
) => Promise<void>;

/**
 * CUS-4 + LEAD-32: the client module keeps a linked client with the lead's assignee. It listens
 * here rather than being imported, since it depends on this module (docs/kien-truc-backend.md,
 * section 6.2). Assigning, releasing, importing, deleting, restoring and merging all tell it.
 */
@Injectable()
export class LeadReassignService {
  private readonly reassignListeners: ReassignListener[] = [];

  onReassign(listener: ReassignListener): void {
    this.reassignListeners.push(listener);
  }

  /** Inside the caller's transaction: these leads changed hands, or were deleted, restored or merged. */
  async reassigned(
    scope: Scope,
    leadIds: string[],
    now: Date,
    db: EntityManager,
  ): Promise<void> {
    if (leadIds.length === 0) return;
    for (const listener of this.reassignListeners)
      await listener(scope, leadIds, now, db);
  }
}
