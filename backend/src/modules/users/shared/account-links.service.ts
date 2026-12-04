import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';

/**
 * What managing an account needs done to its sign-in records: invitations, reset links and
 * sessions. Those tables belong to auth, which reads this module's users; so this module declares
 * what it needs and auth registers it at start-up (docs/kien-truc-backend.md, section 6.2).
 */
export interface AccountLinks {
  /** USER-3: a new single-use invitation; returns the link to send. */
  issueInvitation(
    scope: Scope,
    userId: string,
    createdBy: string | null,
    db: EntityManager,
  ): Promise<string>;
  /** USER-16: a new one-hour reset link in place of any earlier one; returns the link. */
  issuePasswordReset(
    scope: Scope,
    userId: string,
    createdBy: string,
    db: EntityManager,
  ): Promise<string>;
  dropInvitations(
    scope: Scope,
    userId: string,
    db: EntityManager,
  ): Promise<void>;
  dropPasswordResets(
    scope: Scope,
    userId: string,
    db: EntityManager,
  ): Promise<void>;
  /** USER-10: signs the user out of every device. */
  endSessions(userId: string, db: EntityManager): Promise<void>;
}

@Injectable()
export class AccountLinksService {
  private links?: AccountLinks;

  register(links: AccountLinks): void {
    this.links = links;
  }

  get(): AccountLinks {
    if (!this.links)
      throw new Error('Nothing has registered the account links (auth module)');
    return this.links;
  }
}
