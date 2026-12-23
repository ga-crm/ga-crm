import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { forbidden } from '../../../common/errors.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { withoutNulls } from '../../../core/persistence/ids.js';
import {
  AgentImportService,
  AgentsService,
  planAgents,
} from '../../agents/agents.api.js';
import type {
  AgentPlan,
  ParsedAgentRow,
  UploaderScope,
} from '../../agents/agents.api.js';
import {
  ActivityImportService,
  planActivities,
  SUCCESS_SHEETS,
} from '../../clients/clients.api.js';
import type {
  ActivityPlan,
  ParsedActivityRow,
} from '../../clients/clients.api.js';
import { LeadImportService, planLeads } from '../../leads/leads.api.js';
import type { LeadPlan, ParsedLeadRow } from '../../leads/leads.api.js';
import { scopeOf } from '../shared/import.access.js';
import { FIRST_DATA_ROW } from '../shared/import.constants.js';
import type { Import, ImportSheet } from '../shared/import.entities.js';
import { ACTIVITIES_SHEET } from '../templates/activity-sheet.data.js';
import { AGENTS_SHEET } from '../templates/agent-sheet.data.js';
import { SUCCESS_SCOPES } from '../templates/import-sheets.data.js';
import type { Planned, StagedRows } from './import-plan.types.js';
import { cellStageCounts, stagedRowsOf } from './import-planning.queries.js';
import { SuccessPlanningService } from './success-planning.service.js';

/**
 * IMP-3 step 4: what an import would do, sheet by sheet. Each sheet's plan is a pure function of
 * the module that owns its data; this service loads what the plans compare with.
 */
@Injectable()
export class ImportPlanningService {
  constructor(
    private readonly agentsService: AgentsService,
    private readonly agentImports: AgentImportService,
    private readonly leadImports: LeadImportService,
    private readonly activityImports: ActivityImportService,
    private readonly successPlanning: SuccessPlanningService,
  ) {}

  /**
   * Every READY sheet planned together: 01_Agents first, because 02-05 may name agents it adds.
   * Validation and commit both call this, so the preview never drifts from what is written.
   */
  async plan(
    actor: Actor,
    current: Import,
    db: EntityManager,
  ): Promise<Planned> {
    const scope = scopeOf(actor);
    // Decided 30/11/2026: only the sheets of the import's scope (none recorded on older imports)
    const allowed =
      current.kind === 'SUCCESS' && current.scope
        ? new Set(SUCCESS_SCOPES[current.scope])
        : null;
    const ready = new Set(
      current.sheets
        .filter(
          (sheet) =>
            sheet.status === 'READY' && (!allowed || allowed.has(sheet.name)),
        )
        .map((sheet) => sheet.name),
    );
    const rowsOfSheet = async (sheet: string) =>
      ready.has(sheet)
        ? await stagedRowsOf(db, scope.tenantId, current.id, sheet)
        : [];
    const planned: Planned = { results: new Map() };

    if (current.kind === 'LEADS') {
      const sheet = [...ready][0];
      planned.lead = await this.planLeadSheet(
        actor,
        current,
        await rowsOfSheet(sheet),
        scope,
        db,
      );
      planned.results.set(sheet, planned.lead);
      return planned;
    }

    if (ready.has(AGENTS_SHEET.name)) {
      planned.agents = await this.planAgentSheet(
        actor,
        await rowsOfSheet(AGENTS_SHEET.name),
        scope,
        db,
      );
      planned.results.set(AGENTS_SHEET.name, planned.agents);
    }
    if (Object.values(SUCCESS_SHEETS).some((sheet) => ready.has(sheet))) {
      planned.success = await this.successPlanning.plan(
        actor,
        scope,
        {
          clients: await rowsOfSheet(SUCCESS_SHEETS.clients),
          policies: await rowsOfSheet(SUCCESS_SHEETS.policies),
          products: await rowsOfSheet(SUCCESS_SHEETS.products),
          applications: await rowsOfSheet(SUCCESS_SHEETS.applications),
        },
        new Set(planned.agents?.seen ?? []),
        db,
        {
          agentFile: current.agentFile ?? undefined,
          byRow: current.source === 'GOOGLE_SHEET',
          handovers: current.handovers?.confirmed,
        },
      );
      for (const [sheet, result] of Object.entries(planned.success.sheets))
        planned.results.set(sheet, result);
    }
    if (ready.has(ACTIVITIES_SHEET.name)) {
      planned.activities = await this.planActivitySheet(
        actor,
        scope,
        (await rowsOfSheet(ACTIVITIES_SHEET.name)) as {
          rowNo: number;
          data: ParsedActivityRow;
        }[],
        new Set(planned.agents?.seen ?? []),
        db,
      );
      planned.results.set(ACTIVITIES_SHEET.name, planned.activities.sheet);
    }
    return planned;
  }

  /** The counts of each sheet: what its plan found, plus what the cell checks already settled. */
  async counts(
    current: Import,
    planned: Planned,
    db: EntityManager,
  ): Promise<ImportSheet[]> {
    const sheets: ImportSheet[] = [];
    for (const sheet of current.sheets) {
      const result = planned.results.get(sheet.name);
      if (!result || sheet.status !== 'READY') {
        sheets.push(sheet);
        continue;
      }
      // Rows settled at the cell stage never reach the plan, so they are counted from their errors
      const parsed = await cellStageCounts(
        db,
        current.tenantId,
        current.id,
        sheet.name,
        FIRST_DATA_ROW,
      );
      sheets.push({
        ...sheet,
        ...result.counts,
        rejected: parsed.rejected + result.counts.rejected,
        warnings: parsed.warnings + result.counts.warnings,
      });
    }
    return sheets;
  }

  private async uploaderScope(
    actor: Actor,
    db: EntityManager,
  ): Promise<UploaderScope> {
    const downline = actor.agentCode
      ? await this.agentImports.downline(actor.tenantId, actor.agentCode, db)
      : [];
    return {
      canEditTree: actor.permissions.includes(Permission.ImportsAgentTree),
      agentCode: actor.agentCode,
      downline: new Set(downline),
    };
  }

  private async planAgentSheet(
    actor: Actor,
    rows: StagedRows,
    scope: Scope,
    db: EntityManager,
  ): Promise<AgentPlan> {
    return planAgents(
      rows as { rowNo: number; data: ParsedAgentRow }[],
      await this.agentImports.existing(scope, db),
      {
        ...(await this.uploaderScope(actor, db)),
        directorCode: await this.agentImports.directorCode(scope, db),
      },
    );
  }

  private async planLeadSheet(
    actor: Actor,
    current: Import,
    rows: StagedRows,
    scope: Scope,
    db: EntityManager,
  ): Promise<LeadPlan> {
    const manages = actor.permissions.includes(Permission.LeadsManage);
    // Decided 13/12/2026 (owner): an agent's file is checked against their own leads; an account
    // that neither manages leads nor has an agent code (ROLE-2, kept until edited) has none, so it
    // may not bring in leads at all rather than write over any agent's
    if (!manages && !actor.agentCode) throw forbidden();
    const parsed = rows as { rowNo: number; data: ParsedLeadRow }[];
    const { existing, locked } = await this.leadImports.existingForImport(
      scope,
      parsed.map((row) => row.data.phone),
      db,
    );
    const agents = await this.agentsService.listForPicker(scope);
    return planLeads(
      parsed,
      existing,
      agents,
      Object.fromEntries(
        (current.agentMapping ?? []).map(({ value, agentCode }) => [
          value,
          agentCode,
        ]),
      ),
      locked,
      // Decided 10/12/2026 (owner): an agent who uploads leads receives them; a lead manager
      // (leads.manage: GA director, Admin) still hands them out through the agent column (IMP-24)
      manages ? undefined : (actor.agentCode ?? undefined),
      // Decided 24/12/2026 (owner): nobody is there to see a name of the sheet go unmatched
      current.source === 'GOOGLE_SHEET',
    );
  }

  /** Section 12.5: loads the stored activities the file names, then runs the pure plan. */
  private async planActivitySheet(
    actor: Actor,
    scope: Scope,
    rows: { rowNo: number; data: ParsedActivityRow }[],
    fileAgents: ReadonlySet<string>,
    db: EntityManager,
  ): Promise<ActivityPlan> {
    const existing = await this.activityImports.existing(
      scope,
      rows.map((row) => row.data.activityId),
      db,
    );
    return planActivities({
      rows,
      existing: new Map(
        existing.map((item) => [
          item.activityId,
          withoutNulls(item) as unknown as Record<string, unknown> & {
            agentCode: string;
          },
        ]),
      ),
      knownAgents: new Set([
        ...(await this.agentImports.codes(scope, db)),
        ...fileAgents,
      ]),
      uploader: await this.successPlanning.uploader(actor, db),
    });
  }
}
