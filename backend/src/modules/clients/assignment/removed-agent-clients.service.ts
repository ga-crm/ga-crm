import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AgentRemovalStepsService } from '../../agents/agents.api.js';
import type { AgentRemoval } from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { ClientLinksService } from '../shared/client-links.service.js';
import {
  linkedClientIds,
  moveApplications,
  movePolicies,
  moveStoredLinks,
  removalCounts,
} from './removed-agent-clients.queries.js';

/**
 * Decided 09/12/2026 (owner): when an agent is removed from the tree, their clients go to the GA
 * director so nothing is lost: the links stored by hand or from a client sheet, the policies they
 * serve and their applications name the director, and who sees and owns each client is worked out
 * again (CUS-4). Runs after the leads (order 10), whose links it reads. Audited per batch (ASG-6).
 * Decided 13/12/2026 (owner): when an account's code changes, its clients follow the new code the
 * same way.
 */
@Injectable()
export class RemovedAgentClientsService implements OnModuleInit {
  constructor(
    private readonly steps: AgentRemovalStepsService,
    private readonly links: ClientLinksService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.steps.register({
      order: 20,
      count: (db, scope, code) => removalCounts(db, scope.tenantId, code),
      move: (removal) => this.move(removal),
    });
  }

  private async move({
    scope,
    actor,
    code,
    toCode,
    reason,
    now,
    db,
  }: AgentRemoval): Promise<Record<string, number>> {
    const { clients } = await removalCounts(db, scope.tenantId, code);
    const ids = await linkedClientIds(db, scope.tenantId, code);
    await moveStoredLinks(db, scope.tenantId, code, toCode);
    const policies = await movePolicies(db, scope.tenantId, code, toCode);
    const applications = await moveApplications(
      db,
      scope.tenantId,
      code,
      toCode,
    );
    await this.links.recomputeLinks(scope, ids, now, db);
    if (ids.length > 0)
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Assign,
          entity: 'client',
          meta: {
            from: code,
            to: toCode,
            reason,
            count: ids.length,
            clientIds: ids,
            policies,
            applications,
          },
        },
        db,
      );
    return { clients, policies: policies.length };
  }
}
