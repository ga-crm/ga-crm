import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/** The accounts on the agent tree, read from `users`, which the users module owns. */
export interface AgentAccounts {
  /** The accounts linked to these agent codes, for the tree screen. */
  withCodes(
    db: EntityManager,
    tenantId: string,
    codes: string[],
  ): Promise<{ id: string; agent_code: string }[]>;
  /** The agent code of the GA director, when they are on the tree. */
  directorCode(db: EntityManager, tenantId: string): Promise<string | null>;
}

/**
 * The users module puts accounts on the tree through this module, so this module declares what it
 * reads of accounts and users registers it at start-up instead of being imported
 * (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class AgentAccountsService {
  private accounts?: AgentAccounts;

  register(accounts: AgentAccounts): void {
    this.accounts = accounts;
  }

  get(): AgentAccounts {
    if (!this.accounts)
      throw new Error(
        'Nothing has registered the agent accounts (users module)',
      );
    return this.accounts;
  }
}
