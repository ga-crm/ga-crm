import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { normalizeName } from '../../../common/normalize.js';
import type { Scope } from '../../../common/rbac.js';
import { newId, withoutNulls } from '../../../core/persistence/ids.js';
import { GeoService } from '../../geo/geo.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { ProductsService } from '../../products/products.api.js';
import { assignedNotice } from '../assignment/lead-assignment.rules.js';
import { LeadReleaseService } from '../assignment/lead-release.service.js';
import type { TextKind } from '../options/lead-options.rules.js';
import { LeadOptionsService } from '../options/lead-options.service.js';
import type { Lead } from '../shared/lead.entities.js';
import { LeadDeadlineService } from '../shared/lead-deadline.service.js';
import { LeadReassignService } from '../shared/lead-reassign.service.js';
import type { ExistingLead, LeadPlan } from './lead-import-plan.types.js';
import { rowInstant } from './lead-import-plan.rules.js';
import {
  addFollowUpRows,
  addLeadRow,
  type ImportContext,
  type ImportRows,
} from './lead-import-rows.rules.js';
import {
  insertHistoryRows,
  insertNoteRows,
  leadsWithPhones,
  storedLeads,
  writeLeads,
} from './lead-import.queries.js';
import { TaskStoreService } from '../activity/task-store.service.js';
import { CampaignStoreService } from '../shared/campaign-store.service.js';

const sameText = (a: string | null | undefined, b: string | null) =>
  normalizeName(a ?? '') === normalizeName(b ?? '');

/** Section 12.4: what a lead file writes, inside the import's commit transaction. */
@Injectable()
export class LeadImportService {
  constructor(
    private readonly leadOptions: LeadOptionsService,
    private readonly notifications: NotificationsService,
    private readonly products: ProductsService,
    private readonly geo: GeoService,
    private readonly hooks: LeadReassignService,
    private readonly deadlines: LeadDeadlineService,
    private readonly releases: LeadReleaseService,
    private readonly taskStore: TaskStoreService,
    private readonly campaignStore: CampaignStoreService,
  ) {}

  /** Section 12.4: everything one import does to leads, inside the commit transaction. */
  async applyImportPlan(
    plan: LeadPlan,
    scope: Scope,
    importId: string,
    userId: string,
    now: Date,
    db: EntityManager,
  ): Promise<void> {
    const { tenantId } = scope;
    const deadline = await this.deadlines.deadline(scope, db);
    await this.matchSources(plan, scope, userId, db);
    // What the file's updates are compared with: the links its texts may change, and the agent a
    // file note on an unmoved lead belongs to (NOTE-7)
    const updatedIds = plan.writes.flatMap((write) => write.leadId ?? []);
    const stored = new Map(
      (await storedLeads(db, tenantId, updatedIds)).map((lead) => [
        lead.id,
        lead,
      ]),
    );
    await this.linkProducts(plan, stored, db);
    const droppedWard = this.linkProvinces(plan, stored);

    // IMP-28: a campaign the GA does not have leaves the lead's own (decided 22/12/2026, owner)
    const campaignIds = new Map(
      [...(await this.campaignStore.get().campaignsByName(db, scope))].map(
        ([name, campaign]) => [name, campaign.id],
      ),
    );

    const context: ImportContext = {
      tenantId,
      importId,
      userId,
      now,
      deadline,
      stored,
      droppedWard,
      campaignIds,
    };
    const rows: ImportRows = {
      inserts: [],
      updates: [],
      historyRows: [],
      notes: [],
      taskRows: [],
      movedIds: [],
      handedTo: new Map<string, string[]>(),
    };

    for (const write of plan.writes) {
      const leadId = write.leadId ?? newId();
      if (write.assignTo)
        rows.handedTo.set(write.assignTo, [
          ...(rows.handedTo.get(write.assignTo) ?? []),
          leadId,
        ]);
      const stamp = write.rowDate ? rowInstant(write.rowDate) : now;
      addLeadRow(rows, write, leadId, stamp, context);
      addFollowUpRows(rows, write, leadId, stamp, context);
    }

    await this.writeRows(plan, scope, rows, context, db);
    await this.settleDropped(scope, rows, context, db);
  }

  /**
   * Decided 20/12/2026 (owner): rows saying "Chốt xịt" and rows giving a lead to someone settle as
   * on the app (`LeadReleaseService.settleGiven`).
   */
  private async settleDropped(
    scope: Scope,
    rows: ImportRows,
    { importId, userId, now }: ImportContext,
    db: EntityManager,
  ): Promise<void> {
    const written = [...rows.inserts, ...rows.updates];
    // Each row's own time, as the file's history has it
    const at = new Map(
      written.map((row) => [row.id as string, row.updatedAt as Date]),
    );
    const idsWhere = (test: (row: Record<string, unknown>) => boolean) =>
      new Set(written.filter(test).map((row) => row.id as string));
    const stated = idsWhere((row) => row.careStatus === 'DROPPED');
    const given = idsWhere((row) => !!row.assignedAgentCode);
    if (stated.size === 0 && given.size === 0) return;
    await this.releases.settleGiven(
      scope,
      stated,
      given,
      { id: userId },
      now,
      db,
      { importId, at },
    );
  }

  /**
   * IMP-25, changed 22/12/2026 (owner): a file's sources and phone sources are read from the GA's
   * lists and never added to them. The rows were read against the lists when the file was uploaded
   * (`parseLeadRow`); this reads them again, since a value may have been hidden or moved while the
   * file waited. One the GA does not list is "Chưa xác định" on a new lead; an existing lead keeps
   * its own.
   */
  private async matchSources(
    plan: LeadPlan,
    scope: Scope,
    userId: string,
    db: EntityManager,
  ): Promise<void> {
    const read = (kind: TextKind, field: 'source' | 'phoneSource') =>
      this.leadOptions.matchLabels(
        scope,
        kind,
        [...new Set(plan.writes.flatMap((write) => write.values[field] || []))],
        db,
      );
    const sources = await read('source', 'source');
    const phoneSources = await read('phone_source', 'phoneSource');
    let undetermined: string | undefined;
    for (const { leadId, values } of plan.writes) {
      const source = values.source && sources.get(values.source);
      if (source) values.source = source;
      else if (leadId) delete values.source;
      else
        values.source = undetermined ??=
          await this.leadOptions.undeterminedSource(scope, userId, db);
      const phoneSource =
        values.phoneSource && phoneSources.get(values.phoneSource);
      if (phoneSource) values.phoneSource = phoneSource;
      else delete values.phoneSource;
    }
  }

  /**
   * TENANT-5: a "SẢN PHẨM" cell naming a catalogue product (code or name) links the lead to it;
   * the text stays as written either way. A changed text naming no product unlinks it.
   */
  private async linkProducts(
    plan: LeadPlan,
    stored: Map<string, Lead>,
    db: EntityManager,
  ): Promise<void> {
    const productOf = await this.products.matchText(
      db,
      plan.writes.flatMap((write) => write.values.productInterest || []),
    );
    for (const write of plan.writes) {
      const text = write.values.productInterest;
      if (!text) continue;
      const values = write.values as Record<string, unknown>;
      const code = productOf.get(text);
      if (code) values.productCode = code;
      const lead = write.leadId ? stored.get(write.leadId) : undefined;
      if (!code && lead?.productCode && !sameText(text, lead.productInterest))
        values.productCode = null;
    }
  }

  /**
   * Decided 26/11/2026: a "TỈNH/TP" cell naming a current province links the lead to it. As the
   * manual update does, another province drops the commune of the old one, and a changed text
   * naming no province unlinks both; the history names the commune dropped, returned by lead id.
   */
  private linkProvinces(
    plan: LeadPlan,
    stored: Map<string, Lead>,
  ): Map<string, string | null> {
    const droppedWard = new Map<string, string | null>();
    for (const write of plan.writes) {
      const text = write.values.province;
      if (!text) continue;
      const values = write.values as Record<string, unknown>;
      const provinceCode = this.geo.matchProvince(text);
      if (provinceCode) values.provinceCode = provinceCode;
      const lead = write.leadId ? stored.get(write.leadId) : undefined;
      if (!lead) continue;
      const next =
        provinceCode ??
        (sameText(text, lead.province) ? lead.provinceCode : null);
      if (next === lead.provinceCode) continue;
      values.provinceCode = next;
      if (lead.wardCode) {
        values.wardCode = null;
        droppedWard.set(lead.id, this.geo.ward(lead.wardCode)?.name ?? null);
      }
    }
    return droppedWard;
  }

  /** Writes what the import gathered, then tells each agent what the file handed them. */
  private async writeRows(
    plan: LeadPlan,
    scope: Scope,
    rows: ImportRows,
    { tenantId, userId, now }: ImportContext,
    db: EntityManager,
  ): Promise<void> {
    await writeLeads(db, tenantId, rows.inserts, rows.updates);
    // CUS-4: a linked client follows a lead the file hands to someone else
    await this.hooks.reassigned(
      scope,
      plan.writes.flatMap((write) =>
        write.leadId && write.assignTo ? [write.leadId] : [],
      ),
      now,
      db,
    );
    // LEAD-22: the previous agent's automatic task ends with the reassignment
    if (rows.movedIds.length > 0)
      await this.taskStore
        .get()
        .cancelAutoAssignTasks(db, tenantId, rows.movedIds);
    // Decided 13/12/2026: the open tasks follow the lead to the agent the file gives it
    for (const [agentCode, ids] of rows.handedTo)
      await this.taskStore
        .get()
        .handOverOpenTasks(db, tenantId, ids, agentCode);
    await insertHistoryRows(db, rows.historyRows);
    await insertNoteRows(db, rows.notes);
    await this.taskStore.get().insertTaskRows(db, rows.taskRows);
    // NTF-2: one notice per agent the file hands leads to ("n lead")
    for (const [agentCode, ids] of rows.handedTo)
      await this.notifications.notifyAgentLater(
        scope,
        agentCode,
        assignedNotice(ids),
        {
          except: userId,
          db,
        },
      );
  }

  /** What planLeads needs to know about the leads an import touches. */
  async existingForImport(
    scope: Scope,
    phones: string[],
    db: EntityManager,
  ): Promise<{ existing: Map<string, ExistingLead>; locked: Set<string> }> {
    const found = await leadsWithPhones(db, scope, phones);
    const locked = await this.releases.lockedOwnLeads(scope, found, db);
    return {
      existing: new Map(
        found.map((lead) => [
          lead.phone,
          withoutNulls(lead) as unknown as ExistingLead,
        ]),
      ),
      locked,
    };
  }
}
