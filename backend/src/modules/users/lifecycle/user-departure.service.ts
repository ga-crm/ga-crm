import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';

/** Open question 12e: how many records each of these agent codes holds, by code. */
export type CountsByCode = (
  db: EntityManager,
  tenantId: string,
  codes: string[],
) => Promise<Map<string, number>>;

/** Decided 30/11/2026 (slice 7e): the assistant forgets what it learnt about this user. */
export type AssistantForgetter = (
  db: EntityManager,
  scope: Scope,
  userId: string,
) => Promise<void>;

/**
 * What someone leaving the GA still holds, and what goes with them. Open leads, owned clients and
 * the assistant's memories live in leads, clients and ai, which all depend on this module; so it
 * declares what it needs and each registers its part at start-up (docs/kien-truc-backend.md,
 * section 6.2). leads also reads the owned clients here for the list of departed work.
 */
@Injectable()
export class UserDepartureService {
  private openLeadCounts?: CountsByCode;
  private ownedClientCounts?: CountsByCode;
  private forgetter?: AssistantForgetter;

  onOpenLeads(counts: CountsByCode): void {
    this.openLeadCounts = counts;
  }

  onOwnedClients(counts: CountsByCode): void {
    this.ownedClientCounts = counts;
  }

  onForget(forgetter: AssistantForgetter): void {
    this.forgetter = forgetter;
  }

  /** LEAD-23: the open leads assigned to each code. */
  openLeads(db: EntityManager, tenantId: string, codes: string[]) {
    return required(this.openLeadCounts, 'open leads (leads module)')(
      db,
      tenantId,
      codes,
    );
  }

  /** The clients each code owns. */
  ownedClients(db: EntityManager, tenantId: string, codes: string[]) {
    return required(this.ownedClientCounts, 'owned clients (clients module)')(
      db,
      tenantId,
      codes,
    );
  }

  forgetAssistant(db: EntityManager, scope: Scope, userId: string) {
    return required(this.forgetter, 'assistant memories (ai module)')(
      db,
      scope,
      userId,
    );
  }
}

function required<T>(hook: T | undefined, what: string): T {
  if (!hook) throw new Error(`Nothing has registered the ${what}`);
  return hook;
}
