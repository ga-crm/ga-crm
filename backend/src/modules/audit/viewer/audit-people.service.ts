import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

export interface AuditPerson {
  id: string;
  name: string;
  email: string;
}

/** What the audit log screen reads of `users`, which the users module owns. */
export interface AuditPeople {
  /**
   * AUD-5, TEN-3: the ids of the people visible on `db` (row-level security: this tenant's only)
   * whose email contains `email` and who hold `role`, each when given.
   */
  matching(
    db: EntityManager,
    filter: { email?: string; role?: string },
  ): Promise<string[]>;
  /** UI-3: names of these people; row-level security keeps them to this tenant's. */
  byIds(db: EntityManager, ids: string[]): Promise<AuditPerson[]>;
  /** TEN-3: which of these ids are DLVN staff (no tenant). Run as the platform role. */
  staffIds(db: EntityManager, ids: string[]): Promise<string[]>;
}

/**
 * Every module records audit events, users included, so this module declares what its screen
 * reads of people and users registers it at start-up instead of being imported
 * (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class AuditPeopleService {
  private people?: AuditPeople;

  register(people: AuditPeople): void {
    this.people = people;
  }

  get(): AuditPeople {
    if (!this.people)
      throw new Error('Nothing has registered the audit people (users module)');
    return this.people;
  }
}
