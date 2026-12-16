import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { normalizeName, normalizePhone } from '../../../common/normalize.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { scopeOf } from '../shared/agent.access.js';
import { AgentAccountsService } from '../shared/agent-accounts.service.js';
import type { Agent } from '../shared/agent.entities.js';
import { AgentTreeService } from '../tree/agent-tree.service.js';
import type { CreateAgentDto, UpdateAgentDto } from './agent-editing.dto.js';
import {
  agentExists,
  anyAgentOnTree,
  agentRemoved,
  agentWithCode,
  insertAgent,
  lockedAgent,
  reportRanks,
  updateAgent,
} from './agent-editing.queries.js';
import { DIRECTOR_RANK, outranks } from '../shared/agent-rank.rules.js';
import { mayHeadTree, OPTIONAL_FIELDS } from './agent-editing.rules.js';

/**
 * The agent form's rule, checked here too because the UI is not the gate (CLAUDE.md rule 9): an
 * agent cannot stop before they start. A missing date is not checked.
 */
export function assertDatesInOrder(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
): void {
  if (startDate && endDate && endDate < startDate)
    throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.EndBeforeStart);
}

/** Section 17.6: an agent added by hand, changed, or moved under another manager (AGT-5). */
@Injectable()
export class AgentEditingService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly agentTree: AgentTreeService,
    private readonly accounts: AgentAccountsService,
  ) {}

  async create(actor: Actor, dto: CreateAgentDto) {
    assertDatesInOrder(dto.startDate, dto.endDate);
    const scope = scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      if (await agentRemoved(db, scope.tenantId, dto.agentCode))
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.AgentRemoved);
      if (await agentExists(db, scope.tenantId, dto.agentCode))
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.AgentExists);
      const directorCode = await this.directorCode(scope, db);
      // Decided 16/12/2026 (owner): the GA director is the SUM of the GA
      if (dto.agentCode === directorCode && dto.rank !== DIRECTOR_RANK)
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.DirectorRankSum,
        );
      // Decided 09/12/2026 (owner): nobody but the GA director heads the tree
      if (
        !dto.managerCode &&
        !mayHeadTree(
          dto.agentCode,
          directorCode,
          !(await anyAgentOnTree(db, scope.tenantId)),
        )
      )
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.ManagerRequired,
        );
      if (dto.managerCode)
        await this.assertManages(scope, dto.managerCode, dto.rank, db);
      await insertAgent(db, {
        tenantId: scope.tenantId,
        agentCode: dto.agentCode,
        name: dto.name,
        nameNorm: normalizeName(dto.name),
        rank: dto.rank,
        status: dto.status,
        startDate: dto.startDate ?? null,
        gender: dto.gender || null,
        dob: dto.dob || null,
        endDate: dto.endDate || null,
        officeCode: dto.officeCode || null,
        phone: dto.phone ? normalizePhone(dto.phone) : null,
        managerCode: dto.managerCode ?? null,
      });
      await this.agentTree.rebuildTree(scope, db);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'agent',
          entityId: dto.agentCode,
          // AUD-4: no birth date or phone in the log
          meta: { rank: dto.rank, managerCode: dto.managerCode ?? null },
        },
        db,
      );
      return this.agentTree.get(actor, dto.agentCode, db);
    });
  }

  async update(actor: Actor, code: string, dto: UpdateAgentDto) {
    const scope = scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const agent = await this.requireAgent(scope, code, db);
      // The dates the agent will have once saved: a field the request leaves out keeps its value
      // Only when the request touches a date, so an older record with inverted dates stays editable
      if (dto.startDate !== undefined || dto.endDate !== undefined)
        assertDatesInOrder(
          dto.startDate ?? agent.startDate,
          dto.endDate === undefined ? agent.endDate : dto.endDate || null,
        );
      if (dto.rank && dto.rank !== agent.rank)
        await this.assertRankFits(scope, agent, dto.rank, db);
      const patch: Partial<Agent> = {};
      for (const field of ['name', 'rank', 'status', 'startDate'] as const) {
        const value = dto[field];
        if (value !== undefined && value !== agent[field])
          Object.assign(patch, { [field]: value });
      }
      if (dto.name) patch.nameNorm = normalizeName(dto.name);
      for (const field of OPTIONAL_FIELDS) {
        if (dto[field] === undefined) continue;
        const raw = dto[field] || null;
        const value = field === 'phone' && raw ? normalizePhone(raw) : raw;
        if (value !== agent[field]) Object.assign(patch, { [field]: value });
      }
      const changed = Object.keys(patch).filter(
        (field) => field !== 'nameNorm',
      );
      if (changed.length > 0) {
        await updateAgent(db, agent.id, patch);
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Update,
            entity: 'agent',
            entityId: code,
            // AUD-4: field names only, because these values include personal data
            meta: { fields: changed },
          },
          db,
        );
      }
      return this.agentTree.get(actor, code, db);
    });
  }

  /** AGT-5 */
  async setManager(actor: Actor, code: string, managerCode: string | null) {
    const scope = scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const agent = await this.requireAgent(scope, code, db);
      // Decided 09/12/2026 (owner): the GA director heads the tree and everyone else has a manager
      const directorCode = await this.directorCode(scope, db);
      if (code === directorCode && managerCode)
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.DirectorHeadsTree,
        );
      if (!managerCode && code !== directorCode)
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.ManagerRequired,
        );
      if (managerCode) {
        if (managerCode === code)
          throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ManagerCycle);
        const manager = await agentWithCode(db, scope.tenantId, managerCode);
        if (!manager)
          throw new ApiException(
            HttpStatus.BAD_REQUEST,
            ErrorCode.ManagerNotFound,
          );
        if (manager.ancestors.includes(code))
          throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ManagerCycle);
        // Decided 16/12/2026 (owner): the new manager ranks above the agent
        if (!outranks(manager.rank, agent.rank))
          throw new ApiException(
            HttpStatus.BAD_REQUEST,
            ErrorCode.ManagerRankTooLow,
          );
      }
      await updateAgent(db, agent.id, { managerCode, managerFixed: true });
      await this.agentTree.rebuildTree(scope, db);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'agent',
          entityId: code,
          meta: {
            before: { managerCode: agent.managerCode },
            after: { managerCode },
          },
        },
        db,
      );
      return this.agentTree.get(actor, code, db);
    });
  }

  private directorCode(scope: Scope, db: EntityManager) {
    return this.accounts.get().directorCode(db, scope.tenantId);
  }

  /** The manager an agent of this rank is put under: on the tree and above them (16/12/2026). */
  private async assertManages(
    scope: Scope,
    managerCode: string,
    rank: Agent['rank'],
    db: EntityManager,
  ): Promise<Agent> {
    const manager = await agentWithCode(db, scope.tenantId, managerCode);
    if (!manager)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.ManagerNotFound);
    if (!outranks(manager.rank, rank))
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.ManagerRankTooLow,
      );
    return manager;
  }

  /**
   * Decided 16/12/2026 (owner): a new rank keeps the tree in order: the director stays SUM, the
   * agent stays below their manager and above everyone they manage.
   */
  private async assertRankFits(
    scope: Scope,
    agent: Agent,
    rank: Agent['rank'],
    db: EntityManager,
  ): Promise<void> {
    if (
      agent.agentCode === (await this.directorCode(scope, db)) &&
      rank !== DIRECTOR_RANK
    )
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.DirectorRankSum);
    // A manager not on the tree (not loaded yet, AGT-3) has no rank to compare with
    const manager = agent.managerCode
      ? await agentWithCode(db, scope.tenantId, agent.managerCode)
      : null;
    if (manager && !outranks(manager.rank, rank))
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.ManagerRankTooLow,
      );
    const reports = await reportRanks(db, scope.tenantId, agent.agentCode);
    if (reports.some((report) => !outranks(rank, report)))
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.RankBelowReports);
  }

  private async requireAgent(
    scope: Scope,
    code: string,
    db: EntityManager,
  ): Promise<Agent> {
    const agent = await lockedAgent(db, scope.tenantId, code);
    if (!agent) throw notFound();
    return agent;
  }
}
