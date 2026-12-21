import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import type { Sql } from '../../../core/persistence/fragment.js';
import { and } from '../../../core/persistence/fragment.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { runsGa } from '../../access/access.api.js';
import { AgentsService } from '../../agents/agents.api.js';
import { noticeRecords } from '../../notifications/notifications.api.js';
import { signalWindows } from '../care/care-signals.rules.js';
import type { ListSignal } from '../care/care-signals.rules.js';
import { ClientAccess } from '../shared/client.access.js';
import { policiesNaming, visiblePolicies } from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';
import {
  isActiveStatus,
  isLapsedStatus,
} from '../shared/client-links.rules.js';
import { todayInVietnam } from '../shared/client.rules.js';
import type { ListClientsQueryDto } from './client-list.dto.js';
import {
  bornInMonth,
  clientIdIn,
  clientSearch,
  countListed,
  listPage,
  listScope,
  policyStatuses,
  signalClients,
  signalPolicies,
  signalPolicyFilter,
  statusIn,
  tierIs,
} from './client-list.queries.js';
import { clientListRow } from './client-list.view.js';

/** CUS-14 + SIG-1: the client list, its signal tabs and their counts. */
@Injectable()
export class ClientListService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly agents: AgentsService,
  ) {}

  /**
   * SIG-1: the clients a list tab gathers, worked out from the policies this person sees, with the
   * same rules as the client page (section 10.11). Also used by the care workload report (R7).
   */
  async signalClause(
    scope: Scope,
    reach: Reach,
    signal: ListSignal,
    today: string,
    db: EntityManager,
  ): Promise<Sql> {
    const window = signalWindows(today);
    if (signal === 'birthday') return bornInMonth(window.month);
    // Statuses are free text from Success, so find the ones that say lapsed or ended (CUS-10)
    const filter =
      signal === 'lapsed'
        ? statusIn(
            (await policyStatuses(db, scope, reach)).filter((status) =>
              isLapsedStatus(status),
            ),
          )
        : signalPolicyFilter(signal, today, window);
    const policies = await signalPolicies(db, scope, reach, filter);
    // Premium and debt signals belong to the holder; maturity and lapse to anyone on the policy
    const roles =
      signal === 'due' || signal === 'debt' ? ['PO'] : ['PO', 'LI', 'BEN'];
    const ids = new Set<string>();
    for (const policy of policies) {
      if (
        (signal === 'due' || signal === 'maturity') &&
        !isActiveStatus(policy.status)
      )
        continue;
      for (const link of policy.clients)
        if (!link.endedAt && roles.includes(link.role)) ids.add(link.clientId);
    }
    return signalClients([...ids], signal === 'lapsed');
  }

  /** SIG-1: the count of every tab, 0 when there is none. */
  async counts(actor: Actor, query: ListClientsQueryDto) {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const reach = await this.access.reach(actor, db);
      const base = listScope(actor, reach, query.agents);
      const today = todayInVietnam();
      const count = async (signal?: ListSignal) =>
        countListed(
          db,
          scope,
          and(
            base,
            signal &&
              (await this.signalClause(scope, reach, signal, today, db)),
          ),
        );
      return {
        all: await count(),
        due: await count('due'),
        debt: await count('debt'),
        maturity: await count('maturity'),
        birthday: await count('birthday'),
        lapsed: await count('lapsed'),
      };
    });
  }

  async list(actor: Actor, query: ListClientsQueryDto) {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const reach = await this.access.reach(actor, db);
      const today = todayInVietnam();
      const search = clientSearch(reach, query.q);
      // Decided 16/12/2026 (owner): a notice opens the list of its clients; someone else's lists none
      const noticeIds = query.notice
        ? ((await noticeRecords(db, scope.tenantId, actor.id, query.notice)) ??
          [])
        : null;
      const where = and(
        listScope(actor, reach, query.agents),
        noticeIds && clientIdIn(noticeIds),
        query.signal &&
          (await this.signalClause(scope, reach, query.signal, today, db)),
        query.tier && tierIs(query.tier),
        search,
      );
      const [items, total] = await listPage(
        db,
        scope,
        where,
        query.page,
        query.pageSize,
      );

      const policies = await visiblePolicies(
        db,
        scope,
        reach,
        policiesNaming(items.map((client) => client.id)),
      );
      const agentNames = await this.agents.namesByCode(
        scope,
        [...new Set(items.flatMap((client) => client.ownerAgentCodes))],
        db,
      );
      return {
        items: items.map((client) =>
          clientListRow(client, {
            phone: this.access.phoneOf(actor, client, reach),
            policies,
            agentNames,
            today,
            // CUS-6, as on the client page and the contract list
            canEdit:
              runsGa(actor) ||
              (!!actor.agentCode &&
                client.ownerAgentCodes.includes(actor.agentCode)),
          }),
        ),
        page: query.page,
        pageSize: query.pageSize,
        total,
      };
    });
  }
}
