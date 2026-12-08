import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AgentAccountsService } from '../../agents/agents.api.js';
import { AuditPeopleService } from '../../audit/audit.api.js';
import { NotificationUsersService } from '../../notifications/notifications.api.js';
import { SeatCountService } from '../../tenants/tenants.api.js';
import { activeUserIdsWithRoles } from './user-lookups.queries.js';
import {
  activeRecipients,
  activeUsersByAgent,
  activeUsersFor,
  auditPeopleByIds,
  auditPeopleMatching,
  directorAgentCode,
  notificationPrefsOf,
  seatsTaken,
  staffIds,
  usersWithCodes,
  writeNotificationPrefs,
} from './user-hooks.queries.js';

/**
 * agents, audit, notifications and tenants need to read (and notifications to write) `users`,
 * which this module owns, but this module calls them. So each declares what it needs and this
 * registers it at start-up (docs/kien-truc-backend.md, section 6.2), as auth does for AccountLinks.
 */
@Injectable()
export class UserHooksService implements OnModuleInit {
  constructor(
    private readonly agentAccounts: AgentAccountsService,
    private readonly auditPeople: AuditPeopleService,
    private readonly notificationUsers: NotificationUsersService,
    private readonly seats: SeatCountService,
  ) {}

  onModuleInit(): void {
    this.agentAccounts.register({
      withCodes: usersWithCodes,
      directorCode: directorAgentCode,
    });
    this.auditPeople.register({
      matching: auditPeopleMatching,
      byIds: auditPeopleByIds,
      staffIds,
    });
    this.notificationUsers.register({
      active: activeUsersFor,
      recipients: activeRecipients,
      activeByAgent: activeUsersByAgent,
      withRoles: activeUserIdsWithRoles,
      prefsOf: notificationPrefsOf,
      writePrefs: writeNotificationPrefs,
    });
    this.seats.register(seatsTaken);
  }
}
