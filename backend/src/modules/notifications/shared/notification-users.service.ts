import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { NotificationPrefs } from './notification.rules.js';

export interface ActiveUserRow {
  id: string;
  email: string;
  name: string;
  tenant_id: string;
  roles: string[];
  agent_code: string | null;
}

export type PrefsRow = { notification_prefs: NotificationPrefs | null };

/**
 * What sending reads and writes of `users`, which the users module owns: who may receive, by id
 * or agent code (NTF-5), and the notification preferences kept on the account (NTF-3).
 */
export interface NotificationUsers {
  /** CMT-5: active users of a GA, by id or by a name / email search. */
  active(
    db: EntityManager,
    tenantId: string,
    options: { ids?: string[]; q?: string; except?: string; limit?: number },
  ): Promise<ActiveUserRow[]>;
  /** NTF-5: the active users among these ids, with their roles and preferences. */
  recipients(
    db: EntityManager,
    tenantId: string,
    ids: string[],
  ): Promise<({ id: string; roles: string[] } & PrefsRow)[]>;
  /** The active users holding these agent codes (ROLE-2: one per code). */
  activeByAgent(
    db: EntityManager,
    tenantId: string,
    codes: string[],
  ): Promise<{ id: string; agent_code: string }[]>;
  /** The active users holding one of these roles, but one person. */
  withRoles(
    db: EntityManager,
    tenantId: string,
    exceptUserId: string,
    roles: readonly string[],
  ): Promise<{ id: string }[]>;
  /** NTF-3: one person's preferences; `lock` holds the row until the transaction ends. */
  prefsOf(
    db: EntityManager,
    tenantId: string,
    userId: string,
    lock: boolean,
  ): Promise<PrefsRow[]>;
  writePrefs(
    db: EntityManager,
    tenantId: string,
    userId: string,
    prefs: Record<string, { inApp?: boolean }>,
  ): Promise<void>;
}

/**
 * Users sends notifications through this module, so this module declares what it needs of
 * accounts and users registers it at start-up instead of being imported
 * (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class NotificationUsersService {
  private users?: NotificationUsers;

  register(users: NotificationUsers): void {
    this.users = users;
  }

  get(): NotificationUsers {
    if (!this.users)
      throw new Error('Nothing has registered the notification users (users module)');
    return this.users;
  }
}
