import { Injectable } from '@nestjs/common';
import type { Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import {
  isActiveStatus,
  policiesDueBetween,
  signalClients,
} from '../../clients/clients.api.js';
import {
  BIRTHDAY_DAYS,
  NotificationsService,
  PREMIUM_DUE_DAYS,
  nextDayMonths,
} from '../../notifications/notifications.api.js';
import { addDays } from '../shared/work.rules.js';

/** SIG-2: the care signals of the morning round (RemindersJob). */
@Injectable()
export class CareSignalsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * SIG-2: premiums due within 7 days and birthdays within 3 days, told once to each agent who owns
   * the client (CUS-6). Only what is new since the last notice counts.
   */
  async careSignals(scope: Scope, today: string): Promise<void> {
    const days = nextDayMonths(today, BIRTHDAY_DAYS);
    const { due, clients } = await this.tenantDb.run(scope, async (db) => {
      const policies = await policiesDueBetween(
        db,
        scope.tenantId,
        today,
        addDays(today, PREMIUM_DUE_DAYS),
      );
      const due = policies.filter((policy) => isActiveStatus(policy.status));
      const clients = await signalClients(
        db,
        scope.tenantId,
        due.flatMap((policy) => policy.holderClientId ?? []),
        days,
      );
      return { due, clients };
    });
    const owners = new Map(
      clients.map((client) => [client.id, client.ownerAgentCodes]),
    );
    const year = today.slice(0, 4);
    const items: {
      agent: string;
      kind: 'premium' | 'birthday';
      key: string;
    }[] = [];
    for (const policy of due)
      for (const agent of owners.get(policy.holderClientId ?? '') ?? [])
        items.push({
          agent,
          kind: 'premium',
          key: `due:${agent}:${policy.policyNo}:${policy.premiumDueDate}`,
        });
    for (const client of clients)
      if (client.birthDayMonth && days.includes(client.birthDayMonth))
        for (const agent of client.ownerAgentCodes)
          items.push({
            agent,
            kind: 'birthday',
            key: `bday:${agent}:${client.id}:${year}`,
          });
    if (items.length === 0) return;
    const fresh = await this.notifications.claim(
      scope,
      items.map((item) => item.key),
    );
    const tally = new Map<string, { premiumDue: number; birthdays: number }>();
    for (const item of items.filter((entry) => fresh.has(entry.key))) {
      const row = tally.get(item.agent) ?? { premiumDue: 0, birthdays: 0 };
      if (item.kind === 'premium') row.premiumDue += 1;
      else row.birthdays += 1;
      tally.set(item.agent, row);
    }
    for (const [agentCode, data] of tally)
      await this.notifications.notifyAgent(scope, agentCode, {
        type: 'CLIENT_SIGNALS',
        data,
        // Decided 16/12/2026 (owner): the client list on the tab of what it tells, premiums first
        link: `/clients?signal=${data.premiumDue > 0 ? 'due' : 'birthday'}`,
      });
  }
}
