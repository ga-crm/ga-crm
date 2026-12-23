import { Injectable } from '@nestjs/common';
import { GeoService } from '../../geo/geo.api.js';
import type { EntityManager } from 'typeorm';
import { Permission, Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { withoutNulls } from '../../../core/persistence/ids.js';
import { AgentImportService, AgentsService } from '../../agents/agents.api.js';
import {
  clientsByCodeOrId,
  knownSuccessCodes,
  planSuccess,
  storedApplications,
  storedPolicies,
  storedRef,
  SUCCESS_SHEETS,
  successCodesOf,
} from '../../clients/clients.api.js';
import type {
  Application,
  Client,
  Handover,
  ExistingApplication,
  ExistingClient,
  ExistingPolicy,
  ParsedApplicationRow,
  ParsedClientRow,
  ParsedPolicyRow,
  ParsedProductRow,
  Policy,
  SuccessPlan,
  SuccessPlanInput,
} from '../../clients/clients.api.js';
import { ProductsService } from '../../products/products.api.js';
import type { StagedRows } from './import-plan.types.js';
import { oneRowPerClient } from './client-rows.rules.js';
import {
  adoptionsFrom,
  codesOfFile,
  firstAcceptedRows,
  peopleOf,
} from './success-adoption.rules.js';

/** Sheets 02-05 as the pure plan reads them, with what is stored for them. */
interface SuccessInput {
  clients: { rowNo: number; data: ParsedClientRow }[];
  policies: { rowNo: number; data: ParsedPolicyRow }[];
  products: { rowNo: number; data: ParsedProductRow }[];
  applications: { rowNo: number; data: ParsedApplicationRow }[];
  clientCodes: string[];
  existingPolicies: Policy[];
  existingApplications: Application[];
  /** Every stored person's Success code, or `id:<id>` when they have none. */
  codeOf: Map<string, string>;
  knownAgents: Set<string>;
  uploader: SuccessPlanInput['uploader'];
  agentFile?: string;
  byRow: boolean;
  handovers: readonly Handover[];
  now: Date;
}

/** The staged rows of sheets 02-05. */
type SuccessRows = Record<
  'clients' | 'policies' | 'products' | 'applications',
  StagedRows
>;

/** Whose file it is, and for the GA's Google Sheet what its director confirmed. */
export interface SuccessFile {
  agentFile?: string;
  byRow?: boolean;
  handovers?: readonly Handover[];
}

/** The staged rows of 02-05 as the cell checks left them (`parseSuccessRow`). */
const parsedRows = (rows: SuccessRows) => ({
  clients: rows.clients as { rowNo: number; data: ParsedClientRow }[],
  policies: rows.policies as { rowNo: number; data: ParsedPolicyRow }[],
  products: rows.products as { rowNo: number; data: ParsedProductRow }[],
  applications: rows.applications as {
    rowNo: number;
    data: ParsedApplicationRow;
  }[],
});

/**
 * Decided 06/12/2026 (owner): whoever imports customer data owns it. Every policy of a file is
 * written under the uploader's own agent code, whatever agent the file names (its "FC: ..." line or
 * its "Mã đại lý" column), and the file is theirs, so it never takes other agents off a policy.
 * Decided 24/12/2026 (owner): a Google Sheet of the GA's clients names the agent of each row, so
 * its rows keep theirs.
 */
const ownedBy = (
  agentCode: string | undefined,
  policies: SuccessInput['policies'],
): SuccessInput['policies'] =>
  agentCode
    ? policies.map((row) => ({ ...row, data: { ...row.data, agentCode } }))
    : policies;

/** Section 12.2 + 12.3: sheets 02-05 of a Success file, planned on what is stored. */
@Injectable()
export class SuccessPlanningService {
  constructor(
    private readonly agentsService: AgentsService,
    private readonly agentImports: AgentImportService,
    private readonly geo: GeoService,
    private readonly products: ProductsService,
  ) {}

  /** Decided 07/12/2026: a client's province as its official name, so files that write it differently agree. */
  private officialProvinces<T extends { clients: { data: object }[] }>(
    parsed: T,
  ): T {
    const clients = parsed.clients.map((row) => {
      const province = (row.data as { province?: unknown }).province;
      return typeof province === 'string'
        ? {
            ...row,
            data: { ...row.data, province: this.geo.provinceName(province) },
          }
        : row;
    });
    return { ...parsed, clients };
  }

  /** Section 12.2: GA_HEAD writes for the whole GA like imports.tenant_wide; others their scope. */
  async uploader(actor: Actor, db: EntityManager) {
    const scope = actor.agentCode
      ? await this.agentsService.scopeCodes(actor, db)
      : [];
    return {
      tenantWide:
        actor.permissions.includes(Permission.ImportsTenantWide) ||
        actor.roles.includes(Role.GAD),
      reach: actor.reach,
      agentCode: actor.agentCode,
      scope: new Set(scope),
    };
  }

  /** Section 12.2 + 12.3: what sheets 02-05 would do. */
  async plan(
    actor: Actor,
    scope: Scope,
    rows: SuccessRows,
    fileAgents: ReadonlySet<string>,
    db: EntityManager,
    file: SuccessFile = {},
  ): Promise<SuccessPlan> {
    const parsed = this.officialProvinces(parsedRows(rows));
    if (!file.byRow)
      return this.planFile(actor, scope, parsed, fileAgents, db, file);
    const { clients, issues } = oneRowPerClient(parsed.clients);
    const plan = await this.planFile(
      actor,
      scope,
      { ...parsed, clients },
      fileAgents,
      db,
      file,
    );
    const sheet = plan.sheets[SUCCESS_SHEETS.clients];
    if (sheet) {
      sheet.issues.push(...issues);
      sheet.counts.rejected += new Set(issues.map(({ row }) => row)).size;
    }
    return plan;
  }

  /** Loads what the rows touch, then runs the pure plan. */
  private async planFile(
    actor: Actor,
    scope: Scope,
    parsed: ReturnType<typeof parsedRows>,
    fileAgents: ReadonlySet<string>,
    db: EntityManager,
    file: SuccessFile,
  ): Promise<SuccessPlan> {
    const { byRow = false, handovers = [] } = file;
    const { clients, products, applications } = parsed;
    const mine = byRow ? undefined : actor.agentCode;
    const policies = ownedBy(mine, parsed.policies);
    const agentFile = mine ?? file.agentFile;
    const policyNos = [
      ...new Set([
        ...policies.map((row) => row.data.policyNo),
        ...products.map((row) => row.data.policyNo),
      ]),
    ];
    const clientCodes = codesOfFile({ ...parsed, policies });
    const existingPolicies = await storedPolicies(
      db,
      scope.tenantId,
      policyNos,
    );
    const existingApplications = await storedApplications(
      db,
      scope.tenantId,
      applications.map((row) => row.data.applicationNo),
    );

    // Decided 25/11/2026: stored records name people by id; the planner works with the file's
    // codes. Every stored person gets their Success code, or `id:<id>` when they have none.
    const peopleIds = peopleOf(existingPolicies, existingApplications);
    const stored = await successCodesOf(db, scope.tenantId, [...peopleIds]);
    const codeOf = new Map(
      stored.map((person) => [
        person.id,
        person.success_code ?? storedRef(person.id),
      ]),
    );
    const known = new Set(
      await knownSuccessCodes(db, scope.tenantId, clientCodes),
    );
    const knownAgents = new Set([
      ...(await this.agentImports.codes(scope, db)),
      ...fileAgents,
    ]);
    const uploader = byRow
      ? { tenantWide: false, reach: actor.reach, scope: knownAgents }
      : await this.uploader(actor, db);
    const input: SuccessInput = {
      clients,
      policies,
      products,
      applications,
      clientCodes,
      existingPolicies,
      existingApplications,
      codeOf,
      knownAgents,
      uploader,
      agentFile,
      byRow,
      handovers,
      now: new Date(),
    };

    let plan = await this.planWith(scope, input, new Map(), db);
    let adoptions = new Map<string, string>();
    // No row could adopt anyone: the plan above is the plan
    if (
      adoptionsFrom(
        policies.map((row) => row.data),
        existingPolicies,
        known,
        codeOf,
      ).size > 0
    ) {
      adoptions = adoptionsFrom(
        firstAcceptedRows(plan, policies),
        existingPolicies,
        known,
        codeOf,
      );
      if (adoptions.size > 0)
        plan = await this.planWith(scope, input, adoptions, db);
    }
    return {
      ...plan,
      adoptions: [...adoptions].map(([clientCode, clientId]) => ({
        clientCode,
        clientId,
      })),
    };
  }

  /** The pure plan, with the people of `adoptions` already named by their new code. */
  private async planWith(
    scope: Scope,
    input: SuccessInput,
    adoptions: ReadonlyMap<string, string>,
    db: EntityManager,
  ) {
    const codes = new Map(input.codeOf);
    for (const [code, clientId] of adoptions) codes.set(clientId, code);
    const coded = (id: string | null | undefined) =>
      id ? (codes.get(id) ?? storedRef(id)) : undefined;
    const existingClients = await clientsByCodeOrId(
      db,
      scope.tenantId,
      input.clientCodes,
      [...adoptions.values()],
    );
    // Decided 07/12/2026: a product file names products; those the catalogue has are linked to it
    const productCodeOf = await this.products.matcher(db);
    return planSuccess({
      productCodeOf,
      clients: input.clients,
      policies: input.policies,
      products: input.products,
      applications: input.applications,
      existingClients: new Map(
        existingClients.map((item) => {
          const { successCode, ...rest } = withoutNulls(item) as Client;
          const clientCode = successCode ?? codes.get(item.id)!;
          return [clientCode, { ...rest, clientCode } as ExistingClient];
        }),
      ),
      existingPolicies: new Map(
        input.existingPolicies.map((item) => {
          const {
            holderClientId,
            insuredClientId,
            clientIds: _ids,
            ...rest
          } = withoutNulls(item) as Policy;
          return [
            item.policyNo,
            {
              ...rest,
              holderClientCode: coded(holderClientId),
              insuredClientCode: coded(insuredClientId),
              clients: item.clients.map(({ clientId, ...link }) => ({
                ...link,
                clientCode: coded(clientId)!,
              })),
              products: item.products.map(
                ({ insuredClientId: id, ...line }) => ({
                  ...line,
                  insuredCode: coded(id) ?? '',
                }),
              ),
            } as unknown as ExistingPolicy,
          ];
        }),
      ),
      existingApplications: new Map(
        input.existingApplications.map((item) => {
          const { clientId, ...rest } = withoutNulls(item) as Application;
          return [
            item.applicationNo,
            {
              ...rest,
              clientCode: coded(clientId),
            } as unknown as ExistingApplication,
          ];
        }),
      ),
      knownAgents: input.knownAgents,
      uploader: input.uploader,
      agentFile: input.agentFile,
      byRow: input.byRow,
      handovers: input.handovers,
      now: input.now,
    });
  }
}
