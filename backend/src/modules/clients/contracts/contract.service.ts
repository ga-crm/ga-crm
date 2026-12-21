import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, forbidden } from '../../../common/errors.js';
import { Permission, Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { fileDate } from '../../../common/xlsx.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { runsGa } from '../../access/access.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { ClientAccess } from '../shared/client.access.js';
import type { Reach } from '../shared/client.queries.js';
import type { ListContractsQueryDto } from './contract.dto.js';
import { LIST_SIGNALS } from '../care/care-signals.rules.js';
import type { ListSignal } from '../care/care-signals.rules.js';
import { policyStatuses } from '../list/client-list.queries.js';
import {
  isActiveStatus,
  isLapsedStatus,
} from '../shared/client-links.rules.js';
import { todayInVietnam } from '../shared/client.rules.js';
import type { Sql } from '../../../core/persistence/fragment.js';
import {
  contractPage,
  countHolders,
  holderKeyOf,
  holderPage,
  holdersOf,
  policiesOfHolders,
  signalWhere,
} from './contract.queries.js';
import { contractGroup, contractRow } from './contract.view.js';
import type { ContractLookups, ContractRow } from './contract.view.js';
import { contractFileRow, contractWorkbook } from './contract-export.util.js';
import {
  CONTRACT_EXPORT_MAX,
  CONTRACT_FILE_NAME,
} from './contract-file.constants.js';

/**
 * Decided 03/12/2026 (owner): the client list as the insurer's client file, one policy per row with
 * its owner's details (CUS-8: the policies the viewer sees). Contact data is masked unless the viewer
 * looks after the owner (PDP-3).
 */
@Injectable()
export class ContractListService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly agents: AgentsService,
    private readonly audit: AuditService,
  ) {}

  /**
   * SIG-1: the policies behind a tab. Statuses are free text from Success, so the ones in force are
   * read from what this person sees, as on the client list.
   */
  private async signalOf(
    db: EntityManager,
    actor: Actor,
    reach: Reach,
    signal: ListSignal | undefined,
  ): Promise<Sql | null> {
    if (!signal) return null;
    const scope = this.access.scopeOf(actor);
    const statuses = await policyStatuses(db, scope, reach);
    return signalWhere(signal, todayInVietnam(), {
      inForce: statuses.filter((status) => isActiveStatus(status)),
      lapsed: statuses.filter((status) => isLapsedStatus(status)),
    });
  }

  /** SIG-1 (decided 16/12/2026, owner): how many owners each tab of the contract list gathers. */
  async counts(actor: Actor, query: { agent?: string }) {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const reach = await this.access.reach(actor, db);
      const view = { agent: query.agent } as ListContractsQueryDto;
      const result: Record<'all' | ListSignal, number> = {
        all: await countHolders(db, scope, reach, view, null),
        due: 0,
        debt: 0,
        maturity: 0,
        birthday: 0,
        lapsed: 0,
      };
      // One transaction is one connection: the tabs are counted one after the other
      for (const signal of LIST_SIGNALS)
        result[signal] = await countHolders(
          db,
          scope,
          reach,
          view,
          await this.signalOf(db, actor, reach, signal),
        );
      return result;
    });
  }

  /** Whose share "Tỉ lệ chia" shows: the agent filtered on, else the viewer when the list is theirs. */
  private shareOf(actor: Actor, query: ListContractsQueryDto): string | null {
    if (query.agent) return query.agent;
    const wide =
      actor.roles.includes(Role.GAD) || actor.roles.includes(Role.Admin);
    return wide ? null : (actor.agentCode ?? null);
  }

  private async rows(
    actor: Actor,
    query: ListContractsQueryDto,
    page: { offset: number; limit: number },
    exporting?: {
      max: number;
      /** Runs in the same transaction as the read: the export's audit (PDP-8). */
      record: (db: EntityManager, count: number) => Promise<void>;
    },
  ): Promise<{ items: ContractRow[]; total: number }> {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const reach = await this.access.reach(actor, db);
      const { policies, total } = await contractPage(
        db,
        scope,
        reach,
        query,
        page,
        await this.signalOf(db, actor, reach, query.signal),
      );
      if (exporting && total > exporting.max)
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.ExportTooLarge,
        );
      if (exporting) await exporting.record(db, policies.length);
      const holders = await holdersOf(db, scope, policies);
      const lookups = this.lookups(actor, query, reach);
      return {
        items: policies.map((policy) =>
          contractRow(
            policy,
            policy.holderClientId
              ? holders.get(policy.holderClientId)
              : undefined,
            lookups,
          ),
        ),
        total,
      };
    });
  }

  private lookups(
    actor: Actor,
    query: ListContractsQueryDto,
    reach: Reach,
  ): ContractLookups {
    return {
      contactOf: (client) => this.access.contactOf(actor, client, reach),
      shareOf: this.shareOf(actor, query),
      // CUS-6: owners, the director and Admin, as on the client page
      canEdit: (client) =>
        runsGa(actor) ||
        (!!actor.agentCode && client.ownerAgentCodes.includes(actor.agentCode)),
    };
  }

  /**
   * Decided 04/12/2026 (owner): the screen lists policy owners (bên mua), a page of owners by name,
   * each with their details once, how many policies of the list they own, and those policies.
   */
  async list(actor: Actor, query: ListContractsQueryDto) {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const reach = await this.access.reach(actor, db);
      const { keys, total } = await holderPage(
        db,
        scope,
        reach,
        query,
        {
          offset: (query.page - 1) * query.pageSize,
          limit: query.pageSize,
        },
        await this.signalOf(db, actor, reach, query.signal),
      );
      const policies = await policiesOfHolders(db, scope, reach, query, keys);
      const holders = await holdersOf(db, scope, policies);
      const lookups = this.lookups(actor, query, reach);
      const items = keys.map((key) => {
        const owned = policies.filter((policy) => holderKeyOf(policy) === key);
        return contractGroup(key, owned, holders.get(key), lookups);
      });
      return { items, page: query.page, pageSize: query.pageSize, total };
    });
  }

  /** IMP-11: the client file to fill in (decided 10/12/2026: its 30 columns), with one sample row. */
  template(): Promise<Buffer> {
    const sample: ContractRow = {
      policyNo: '000000123',
      holderClientId: null,
      holderName: 'NGUYỄN VĂN MẪU',
      insuredName: 'Nguyễn Văn Mẫu',
      status: 'Đang hiệu lực',
      effectiveDate: '2026-01-15',
      maturityDate: '2046-01-15',
      splitPercent: 100,
      premiumFrequency: 'Năm',
      plannedPremiumVnd: 12000000,
      basePremiumVnd: 12000000,
      unpaidPremiumVnd: null,
      aplDebtVnd: null,
      hasBeneficiary: true,
      holder: {
        successCode: '0000000001',
        province: 'Hà Nội',
        phone: '0900000201',
        email: 'mau@example.com',
        homePhone: null,
        address: 'Số 1 Phố Mẫu, Hà Nội',
        tier: 'Vàng',
        activePolicies: 1,
        lapsedPolicies: 0,
        dob: '1985-05-12',
        gender: 'Nam',
        maritalStatus: 'Đã kết hôn',
        usesDconnect: true,
        dconnectLastLoginAt: new Date('2026-10-06T09:16:00Z'),
        ekycRegistered: true,
        ekycRegisteredAt: new Date('2026-09-23T01:11:00Z'),
        careInfo: 'Khách thích được gọi buổi tối.',
      },
    };
    return contractWorkbook(
      { reportDate: new Date(), agent: { code: '00000000', name: 'Tên FC' } },
      [contractFileRow(sample, 0)],
    );
  }

  /** "Tải về": every policy of the filter as the client file; audited (PDP-8). */
  async export(
    actor: Actor,
    query: ListContractsQueryDto,
    now = new Date(),
  ): Promise<{ fileName: string; content: Buffer }> {
    if (!actor.permissions.includes(Permission.ExportsData)) throw forbidden();
    const scope = this.access.scopeOf(actor);
    const agentCode = this.shareOf(actor, query);
    const { items } = await this.rows(
      actor,
      query,
      { offset: 0, limit: CONTRACT_EXPORT_MAX },
      {
        max: CONTRACT_EXPORT_MAX,
        record: (db, count) =>
          this.audit.record(
            {
              tenantId: scope.tenantId,
              userId: actor.id,
              action: AuditAction.Export,
              entity: 'policy',
              meta: { file: 'contracts', count, agent: agentCode },
            },
            db,
          ),
      },
    );
    const names = agentCode
      ? await this.agents.namesByCode(scope, [agentCode])
      : new Map<string, string>();
    const content = await contractWorkbook(
      {
        reportDate: now,
        agent: agentCode
          ? { code: agentCode, name: names.get(agentCode) ?? null }
          : null,
      },
      items.map((row, index) => contractFileRow(row, index)),
    );
    const day = fileDate(now).split('/').reverse().join('');
    return { fileName: `${CONTRACT_FILE_NAME}_${day}.xlsx`, content };
  }
}
