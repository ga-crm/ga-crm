import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import {
  AgentImportService,
  AgentTreeService,
} from '../../agents/agents.api.js';
import type { AgentPlan } from '../../agents/agents.api.js';
import {
  ActivityImportService,
  ClientLinksService,
  insertRecordChanges,
  LeadLinkService,
  SuccessImportService,
} from '../../clients/clients.api.js';
import type { ActivityPlan, SuccessPlan } from '../../clients/clients.api.js';
import { LeadImportService } from '../../leads/leads.api.js';
import type { LeadPlan } from '../../leads/leads.api.js';
import type { Planned } from '../planning/import-plan.types.js';
import { scopeOf } from '../shared/import.access.js';
import type { Import } from '../shared/import.entities.js';
import { ACTIVITIES_SHEET } from '../templates/activity-sheet.data.js';
import { AGENTS_SHEET } from '../templates/agent-sheet.data.js';
import {
  APPLICATIONS_SHEET,
  CLIENTS_SHEET,
  POLICIES_SHEET,
  PRODUCTS_SHEET,
} from '../templates/success-sheets.data.js';
import {
  agentChangeRows,
  changeFailedKey,
  chunksOf,
} from './import-commit.rules.js';
import type { WriteState, WriteStep } from './import-commit.rules.js';

/** Who writes and when: the same for every step of one commit. */
interface StepContext {
  actor: Actor;
  scope: Scope;
  importId: string;
  now: Date;
  write: WriteState;
  batched: boolean;
}

/**
 * Open question I: the whole write as ordered steps. Together in one transaction they are the
 * old all-or-nothing commit; batched, each step is its own transaction of at most BATCH_SIZE rows.
 */
@Injectable()
export class WriteStepsService {
  constructor(
    private readonly agentTree: AgentTreeService,
    private readonly leadImports: LeadImportService,
    private readonly successImports: SuccessImportService,
    private readonly clientLinks: ClientLinksService,
    private readonly leadLinks: LeadLinkService,
    private readonly activityImports: ActivityImportService,
    private readonly agentImports: AgentImportService,
  ) {}

  steps(
    actor: Actor,
    current: Import,
    planned: Planned,
    now: Date,
    write: WriteState,
    batched: boolean,
  ): WriteStep[] {
    const context: StepContext = {
      actor,
      scope: scopeOf(actor),
      importId: current.id,
      now,
      write,
      batched,
    };
    return [
      ...(planned.lead
        ? this.leadSteps(planned.lead, [...planned.results.keys()][0], context)
        : []),
      ...(planned.agents ? this.agentSteps(planned.agents, context) : []),
      ...(planned.success ? this.successSteps(planned.success, context) : []),
      ...(planned.activities
        ? this.activitySteps(planned.activities, context)
        : []),
    ];
  }

  private leadSteps(
    plan: LeadPlan,
    sheet: string,
    { actor, scope, importId, now, batched }: StepContext,
  ): WriteStep[] {
    return chunksOf(plan.writes, batched).map((writes) => ({
      items: writes.map((item) => ({
        sheet,
        rowNo: item.rowNo,
        key: item.values.phone ?? null,
        isNew: !item.leadId,
      })),
      run: (db) =>
        this.leadImports.applyImportPlan(
          { ...plan, writes },
          scope,
          importId,
          actor.id,
          now,
          db,
        ),
    }));
  }

  private agentSteps(
    plan: AgentPlan,
    { actor, scope, importId, now, write, batched }: StepContext,
  ): WriteStep[] {
    const steps: WriteStep[] = [];
    const parts = chunksOf(plan.writes, batched);
    parts.forEach((writes, index) =>
      steps.push({
        items: writes.map((item) => ({
          sheet: AGENTS_SHEET.name,
          key: item.code,
          isNew: item.isNew,
        })),
        run: async (db) => {
          // Every agent the file mentions is marked seen once, with the last part
          const part = {
            ...plan,
            writes,
            seen: index === parts.length - 1 ? plan.seen : [],
          };
          await this.agentImports.apply(part, scope, importId, now, db);
          // IMP-21: only fields that really changed (`record_changes` belongs to clients)
          await insertRecordChanges(
            db,
            agentChangeRows(part, scope.tenantId, importId, actor.id, now),
          );
        },
      }),
    );
    steps.push({
      items: [],
      sheet: AGENTS_SHEET.name,
      run: async (db) => {
        write.cycles = (await this.agentTree.rebuildTree(scope, db)).length;
      },
    });
    return steps;
  }

  private successSteps(plan: SuccessPlan, context: StepContext): WriteStep[] {
    const { scope, importId, now, batched } = context;
    const steps: WriteStep[] = [];
    const none: SuccessPlan = {
      ...plan,
      clients: [],
      implicitClients: [],
      policies: [],
      applications: [],
      changes: [],
      productCodes: [],
      touchedClients: [],
      handovers: [],
      released: [],
      adoptions: [],
    };
    const apply = (part: Partial<SuccessPlan>) => (db: EntityManager) =>
      this.successImports.applyImport(
        { ...none, ...part },
        scope,
        importId,
        now,
        db,
      );
    // A client added by hand takes the code the file gives them, before anything is matched
    if (plan.adoptions.length > 0)
      steps.push({
        items: [],
        sheet: CLIENTS_SHEET.name,
        run: apply({ adoptions: plan.adoptions }),
      });
    for (const clients of chunksOf(plan.clients, batched))
      steps.push({
        items: clients.map((item) => ({
          sheet: CLIENTS_SHEET.name,
          key: item.clientCode,
          isNew: item.isNew,
        })),
        run: apply({ clients }),
      });
    if (plan.implicitClients.length > 0)
      for (const implicitClients of chunksOf(plan.implicitClients, batched))
        steps.push({
          items: implicitClients.map((item) => ({
            sheet: CLIENTS_SHEET.name,
            key: item.clientCode,
          })),
          run: apply({ implicitClients }),
        });
    if (plan.policies.length > 0)
      for (const policies of chunksOf(plan.policies, batched))
        steps.push({
          items: policies.flatMap((item) => [
            {
              sheet: POLICIES_SHEET.name,
              key: item.state.policyNo,
              isNew: item.isNew,
            },
            { sheet: PRODUCTS_SHEET.name, key: item.state.policyNo },
          ]),
          run: apply({ policies }),
        });
    if (plan.applications.length > 0)
      for (const applications of chunksOf(plan.applications, batched))
        steps.push({
          items: applications.map((item) => ({
            sheet: APPLICATIONS_SHEET.name,
            key: item.applicationNo,
            isNew: item.isNew,
          })),
          run: apply({ applications }),
        });
    steps.push({
      items: [],
      sheet: CLIENTS_SHEET.name,
      run: (db) => this.afterSuccess(plan, context, db),
    });
    return steps;
  }

  /** The last step of sheets 02-05, once every batch is in. */
  private async afterSuccess(
    plan: SuccessPlan,
    { actor, scope, importId, now, write }: StepContext,
    db: EntityManager,
  ): Promise<void> {
    // IMP-21: only fields of stored records that really changed, and were written.
    // People are recorded by client id; the holder and insured codes are not kept (their
    // names are, as holderName and insuredName).
    const written = plan.changes.filter(
      (item) =>
        !write.failed.has(changeFailedKey(item)) &&
        item.field !== 'holderClientCode' &&
        item.field !== 'insuredClientCode',
    );
    const idOf = await this.successImports.idsOfCodes(
      scope,
      [
        ...plan.touchedClients,
        ...plan.released.map((item) => item.clientCode),
        ...written.flatMap((item) =>
          item.entity === 'client'
            ? [item.entityKey]
            : item.entity === 'policy_product'
              ? [item.entityKey.split('/')[2]]
              : [],
        ),
      ],
      db,
    );
    const keyOf = (item: (typeof written)[number]) => {
      if (item.entity === 'client')
        return idOf.get(item.entityKey) ?? item.entityKey;
      if (item.entity !== 'policy_product') return item.entityKey;
      const [policyNo, productCode, code] = item.entityKey.split('/');
      return `${policyNo}/${productCode}/${(code && idOf.get(code)) ?? ''}`;
    };
    await insertRecordChanges(
      db,
      written.map((item) => ({
        tenantId: scope.tenantId,
        ...item,
        entityKey: keyOf(item),
        oldValue: item.oldValue ?? null,
        newValue: item.newValue ?? null,
        importId,
        changedBy: actor.id,
        changedAt: now,
      })),
    );
    await this.clientLinks.release(
      scope,
      plan.released.flatMap(({ clientCode, agentCodes }) => {
        const clientId = idOf.get(clientCode);
        return clientId ? [{ clientId, agentCodes }] : [];
      }),
      db,
    );
    // CUS-4: agent links follow the data, once every batch is in
    await this.clientLinks.recomputeLinks(
      scope,
      plan.touchedClients.flatMap((code) => idOf.get(code) ?? []),
      now,
      db,
    );
    // LEAD-33: linked leads move on once their client has applications or policies
    await this.leadLinks.advanceLinkedLeads(scope, importId, actor.id, now, db);
  }

  private activitySteps(
    plan: ActivityPlan,
    { scope, importId, now, batched }: StepContext,
  ): WriteStep[] {
    if (plan.activities.length === 0) return [];
    return chunksOf(plan.activities, batched).map((activities) => ({
      items: activities.map((item) => ({
        sheet: ACTIVITIES_SHEET.name,
        key: item.activityId,
        isNew: item.isNew,
      })),
      run: (db) =>
        this.activityImports.apply(activities, scope, importId, now, db),
    }));
  }
}
