import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { notFound } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { scopeOf, seesPersonalData, visible } from '../shared/agent.access.js';
import { AgentAccountsService } from '../shared/agent-accounts.service.js';
import { buildTree } from './agent-tree.rules.js';
import type { ListAgentsQueryDto } from './agent-tree.dto.js';
import {
  agentNames,
  agentPage,
  agentsOf,
  agentWithCode,
  movePositions,
  storedPositions,
  treeAgents,
} from './agent-tree.queries.js';
import { toAgentDetail, toListItem, toTreeItem } from './agent.view.js';

/** Section 17.6: the agent directory, the tree screen, one agent, and the tree's rebuild (AGT-3). */
@Injectable()
export class AgentTreeService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly accounts: AgentAccountsService,
  ) {}

  async list(actor: Actor, query: ListAgentsQueryDto) {
    const scope = scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const [items, total] = await agentPage(
        visible(agentsOf(db, scope), actor),
        query,
      );
      const names = await this.managerNames(db, scope, items);
      return {
        items: items.map((agent) => toListItem(agent, names)),
        page: query.page,
        pageSize: query.pageSize,
        total,
      };
    });
  }

  /** Section 17.6: the whole visible tree at once; the screen builds and counts branches from it. */
  async tree(actor: Actor) {
    const scope = scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const items = await treeAgents(visible(agentsOf(db, scope), actor));
      const users = await this.accounts.get().withCodes(
        db,
        scope.tenantId,
        items.map((agent) => agent.agentCode),
      );
      const userByCode = new Map(
        users.map((user) => [user.agent_code, user.id]),
      );
      // Decided 09/12/2026: the screen keeps the GA director at the head of the tree; named only to
      // those who see them on it
      const director = await this.accounts
        .get()
        .directorCode(db, scope.tenantId);
      return {
        items: items.map((agent) =>
          toTreeItem(agent, userByCode.get(agent.agentCode) ?? null),
        ),
        directorCode:
          director && items.some((agent) => agent.agentCode === director)
            ? director
            : null,
      };
    });
  }

  async get(actor: Actor, code: string, outer?: EntityManager) {
    const scope = scopeOf(actor);
    return this.tenantDb.run(
      scope,
      async (db) => {
        const agent = await agentWithCode(
          visible(agentsOf(db, scope), actor),
          code,
        );
        // TEN-3: another GA's agent, and one outside the actor's branch, both look missing
        if (!agent) throw notFound();
        const names = await this.managerNames(db, scope, [agent]);
        return toAgentDetail(agent, names, seesPersonalData(actor));
      },
      outer,
    );
  }

  /** AGT-3: recomputes the whole tenant and writes only what moved. Returns the agents split off cycles. */
  async rebuildTree(scope: Scope, db: EntityManager): Promise<string[]> {
    const all = await storedPositions(db, scope.tenantId);
    const { positions, cycles } = buildTree(
      all.map((agent) => ({
        ...agent,
        managerCode: agent.managerCode ?? undefined,
      })),
    );
    const moved = all.flatMap((agent) => {
      const position = positions.get(agent.agentCode)!;
      return agent.depth !== position.depth ||
        agent.ancestors.join() !== position.ancestors.join()
        ? [{ code: agent.agentCode, ...position }]
        : [];
    });
    if (moved.length > 0) await movePositions(db, scope.tenantId, moved);
    return cycles;
  }

  private async managerNames(
    db: EntityManager,
    scope: Scope,
    agents: { managerCode: string | null }[],
  ): Promise<Map<string, string>> {
    const codes = [
      ...new Set(agents.flatMap(({ managerCode }) => managerCode ?? [])),
    ];
    if (codes.length === 0) return new Map();
    const rows = await agentNames(db, scope.tenantId, codes);
    return new Map(rows.map((row) => [row.agent_code, row.name]));
  }
}
