import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { lockedAgent } from '../editing/agent-editing.queries.js';
import { STOPPED_AGENT_STATUS } from '../shared/agent.constants.js';
import { scopeOf } from '../shared/agent.access.js';
import { AgentAccountsService } from '../shared/agent-accounts.service.js';
import type { Agent } from '../shared/agent.entities.js';
import { AgentTreeService } from '../tree/agent-tree.service.js';
import { agentNames } from '../tree/agent-tree.queries.js';
import { AgentRemovalStepsService } from './agent-removal-steps.service.js';
import {
  directReports,
  markRemoved,
  moveReports,
} from './agent-removal.queries.js';
import { addCounts, vietnamDay } from './agent-removal.rules.js';

/**
 * Decided 09/12/2026 (owner): removing an agent from the tree. Nothing of theirs is lost: their
 * leads, clients, policies and open tasks go to the GA director, their team moves up under their
 * manager, their account is disabled, and the agent row stays, hidden from the tree, so history
 * keeps their name and old reports their figures (AGT-1, DATA-8). All in one transaction, audited.
 */
@Injectable()
export class AgentRemovalService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly agentTree: AgentTreeService,
    private readonly accounts: AgentAccountsService,
    private readonly steps: AgentRemovalStepsService,
  ) {}

  /** What removing this agent would do, for the confirmation. */
  async preview(actor: Actor, code: string) {
    const scope = scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const { agent, directorCode } = await this.check(actor, scope, code, db);
      const reports = await directReports(db, scope.tenantId, code);
      const counts: Record<string, number> = {};
      for (const step of this.steps.all())
        addCounts(counts, await step.count(db, scope, code, 'agent_removed'));
      const names = await this.names(db, scope, [
        directorCode,
        ...this.managerOf(agent),
      ]);
      return {
        director: {
          agentCode: directorCode,
          name: names.get(directorCode) ?? null,
        },
        manager:
          this.managerOf(agent).map((managerCode) => ({
            agentCode: managerCode,
            name: names.get(managerCode) ?? null,
          }))[0] ?? null,
        reports: reports.length,
        counts,
      };
    });
  }

  async remove(actor: Actor, code: string) {
    const scope = scopeOf(actor);
    const now = new Date();
    return this.tenantDb.run(scope, async (db) => {
      const { agent, directorCode } = await this.check(actor, scope, code, db);
      // AGT-5: the team goes up under the removed agent's own manager, a root's team to the top
      const reports = await directReports(db, scope.tenantId, code);
      const managerCode = this.managerOf(agent)[0] ?? null;
      await moveReports(
        db,
        scope.tenantId,
        reports.map((report) => report.agent_code),
        managerCode,
      );
      const moved: Record<string, number> = {};
      for (const step of this.steps.all())
        addCounts(
          moved,
          await step.move({
            scope,
            actor,
            code,
            toCode: directorCode,
            reason: 'agent_removed',
            now,
            db,
          }),
        );
      await markRemoved(db, scope.tenantId, code, {
        stopped: STOPPED_AGENT_STATUS,
        endDate: vietnamDay(now),
        removedBy: actor.id,
        now,
      });
      await this.agentTree.rebuildTree(scope, db);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'agent',
          entityId: code,
          // AUD-4: codes and counts only
          meta: {
            directorCode,
            managerCode,
            reports: reports.map((report) => report.agent_code),
            moved,
          },
        },
        db,
      );
      return { reports: reports.length, counts: moved };
    });
  }

  /** The agent, on the tree, and the GA director who takes their customers. */
  private async check(
    actor: Actor,
    scope: Scope,
    code: string,
    db: EntityManager,
  ): Promise<{ agent: Agent; directorCode: string }> {
    const agent = await lockedAgent(db, scope.tenantId, code);
    if (!agent || agent.removedAt) throw notFound();
    if (code === actor.agentCode)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.CannotRemoveSelf);
    const directorCode = await this.accounts
      .get()
      .directorCode(db, scope.tenantId);
    if (!directorCode)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.DirectorNotOnTree);
    if (directorCode === code)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.AgentIsDirector);
    return { agent, directorCode };
  }

  /** AGT-3: the direct manager is the last ancestor, not `manager_code`, which may be unloaded. */
  private managerOf(agent: Agent): string[] {
    const manager = agent.ancestors.at(-1);
    return manager ? [manager] : [];
  }

  private async names(db: EntityManager, scope: Scope, codes: string[]) {
    const rows = await agentNames(db, scope.tenantId, codes);
    return new Map(rows.map((row) => [row.agent_code, row.name]));
  }
}
