import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { normalizeName } from '../../../common/normalize.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { Permission, Role } from '../../../common/rbac.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { AGENT_RANKS, AGENT_STATUSES } from '../shared/agent.constants.js';
import { AgentAccountsService } from '../shared/agent-accounts.service.js';
import { AgentTreeService } from '../tree/agent-tree.service.js';
import {
  agentExists,
  agentRemoved,
  agentWithCode,
  hasAgentOfRank,
  insertAgent,
  recodeAgent,
} from './agent-editing.queries.js';
import { adminOnly, rankOfRoles } from './agent-editing.rules.js';

/** Who may change the tree while saving an account (decided 26/11/2026). */
const editsTree = (actor: Actor): boolean =>
  actor.permissions.includes(Permission.AgentsEditTree) ||
  actor.roles.includes(Role.PlatformAdmin);

/** An account saved with an agent role and a new code joins the tree (decided 26/11/2026). */
@Injectable()
export class UserAgentService {
  constructor(
    private readonly audit: AuditService,
    private readonly agentTree: AgentTreeService,
    private readonly accounts: AgentAccountsService,
  ) {}

  /**
   * Decided 09/12/2026 (owner): a code of an agent removed from the tree is not given to an account
   * again, by an invite, a change of code or bringing a disabled account back.
   */
  async assertNotRemoved(
    scope: Scope,
    agentCode: string | null | undefined,
    db: EntityManager,
  ): Promise<void> {
    if (agentCode && (await agentRemoved(db, scope.tenantId, agentCode)))
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.AgentRemoved);
  }

  /**
   * Decided 13/12/2026 (owner): when an account's code changes and the new code is not on the tree
   * yet, the agent with the old code takes the new one, keeping its place, its manager and its team
   * (SCOPE-1). Without `agents.edit_tree`, or when the new code is already an agent, the tree is
   * left alone. Returns whether the agent was given the new code.
   */
  async recodeForUser(
    scope: Scope,
    actor: Actor,
    change: { from: string; to: string },
    db: EntityManager,
  ): Promise<boolean> {
    if (!editsTree(actor)) return false;
    if (await agentExists(db, scope.tenantId, change.to)) return false;
    if (!(await recodeAgent(db, scope.tenantId, change.from, change.to)))
      return false;
    await this.agentTree.rebuildTree(scope, db);
    await this.audit.record(
      {
        tenantId: scope.tenantId,
        userId: actor.id,
        action: AuditAction.Update,
        entity: 'agent',
        entityId: change.to,
        meta: { from: change.from, to: change.to, reason: 'code_changed' },
      },
      db,
    );
    return true;
  }

  /**
   * Decided 26/11/2026: an account with an agent role (ROLE-2) whose code is not on the tree yet
   * joins it when the account is saved, in the same transaction, so a staff member added by hand
   * shows in every agent picker (AGT-9), owns clients and leads, and gives their manager a line
   * (SCOPE-1). The rank follows the highest agent role; the manager is the one the form picked.
   * The manager must rank above the account.
   * A code already on the tree is left as it is: the tree stays the place to move an agent, and a
   * later 01_Agents import updates the agent like any other.
   * Returns whether the agent was added. Without `agents.edit_tree` nothing is added and the
   * user list keeps warning about the code (USER-7). The Platform Admin creating a GA (TENANT-2)
   * puts its director at the top of the tree (decided 29/11/2026). An Admin goes right under the
   * director whoever the form named, or at the top while the director has no place on the tree.
   */
  async addForUser(
    scope: Scope,
    actor: Actor,
    user: {
      agentCode: string | null;
      name: string;
      roles: readonly string[];
      managerCode?: string | null;
    },
    db: EntityManager,
  ): Promise<boolean> {
    const rank = rankOfRoles(user.roles);
    if (!rank || !user.agentCode) return false;
    if (!editsTree(actor)) return false;
    if (await agentExists(db, scope.tenantId, user.agentCode)) return false;
    const admin = adminOnly(user.roles);
    const managerCode = admin
      ? await this.accounts.get().directorCode(db, scope.tenantId)
      : user.managerCode || null;
    // Decided 27/11/2026: every agent hangs under someone above them, unless nobody is yet
    if (
      !admin &&
      !managerCode &&
      AGENT_RANKS.indexOf(rank) > 0 &&
      (await hasAgentOfRank(
        db,
        scope.tenantId,
        AGENT_RANKS.slice(0, AGENT_RANKS.indexOf(rank)),
      ))
    )
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.ManagerRequired);
    if (managerCode) {
      const manager =
        managerCode === user.agentCode
          ? null
          : await agentWithCode(db, scope.tenantId, managerCode);
      if (!manager)
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.ManagerNotFound,
        );
      // Decided 26/11/2026: a direct manager ranks above the account (SUM > BM > UM > SA > FC)
      if (AGENT_RANKS.indexOf(manager.rank) >= AGENT_RANKS.indexOf(rank))
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.ManagerRankTooLow,
        );
    }
    await insertAgent(db, {
      tenantId: scope.tenantId,
      agentCode: user.agentCode,
      name: user.name,
      nameNorm: normalizeName(user.name),
      rank,
      status: AGENT_STATUSES[0],
      managerCode,
    });
    await this.agentTree.rebuildTree(scope, db);
    await this.audit.record(
      {
        tenantId: scope.tenantId,
        userId: actor.id,
        action: AuditAction.Create,
        entity: 'agent',
        entityId: user.agentCode,
        meta: { rank, managerCode, from: 'user' },
      },
      db,
    );
    return true;
  }
}
