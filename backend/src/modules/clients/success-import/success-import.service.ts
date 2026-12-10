import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { normalizeName } from '../../../common/normalize.js';
import type { Scope } from '../../../common/rbac.js';
import { ClientLinksService } from '../shared/client-links.service.js';
import {
  addSheetLink,
  adoptCode,
  clientIdsOfCodes,
  insertApplications,
  insertClients,
  insertPolicies,
  updateApplications,
  updateClients,
  updatePolicies,
} from './success-import.queries.js';
import {
  applicationRows,
  namedPeople,
  policyRows,
} from './success-import.rules.js';
import type { ImportStamp } from './success-import.rules.js';
import { refId } from './success-plan.rules.js';
import type { SuccessPlan } from './success-plan.types.js';
import { linkedLeadCounts, TaskStoreService } from '../../leads/leads.api.js';
import {
  clientsToDelete,
  deleteImportedRecords,
  importedRecords,
} from './success-import-removal.queries.js';

/** Section 12.1, IMP-3 step 5: what a Success file writes to the client book. */
@Injectable()
export class SuccessImportService {
  constructor(
    private readonly links: ClientLinksService,
    private readonly tasks: TaskStoreService,
  ) {}

  /**
   * The client id behind each Success code the import names (`clients.success_code`), and behind
   * each `id:<id>` the planner uses for a stored person without one. Unknown codes are left out.
   */
  async idsOfCodes(
    scope: Scope,
    codes: readonly string[],
    db: EntityManager,
  ): Promise<Map<string, string>> {
    const ids = new Map<string, string>();
    const real: string[] = [];
    for (const code of new Set(codes)) {
      const id = refId(code);
      if (id) ids.set(code, id);
      else real.push(code);
    }
    if (real.length > 0)
      for (const row of await clientIdsOfCodes(db, scope, real))
        ids.set(row.success_code, row.id);
    return ids;
  }

  /**
   * Section 12.1, IMP-3 step 5: writes sheets 02-05 of a Success file inside the commit transaction,
   * then works out the links of every client it touched. The plan names people by the file's
   * codes; they are written as client ids (decided 25/11/2026).
   */
  async applyImport(
    plan: SuccessPlan,
    scope: Scope,
    importId: string,
    now: Date,
    db: EntityManager,
  ): Promise<void> {
    const { tenantId } = scope;
    const stamp = { lastImportId: importId, lastSeenAt: now, updatedAt: now };
    const fresh = {
      tenantId,
      origin: 'IMPORT',
      agentLinks: [],
      visibleAgentCodes: [],
      ownerAgentCodes: [],
      createdAt: now,
    };
    await this.writeClients(plan, tenantId, fresh, stamp, now, db);

    // Everyone a policy names is a client (an insured child included), so each gets an id
    const named = namedPeople(plan);
    let idOf = await this.idsOfCodes(scope, [...named.keys()], db);
    const missing = [...named].filter(([code]) => !idOf.has(code));
    if (missing.length > 0) {
      await insertClients(
        db,
        missing.map(([code, label]) => ({
          ...fresh,
          successCode: code,
          name: label,
          nameNorm: normalizeName(label),
          ...stamp,
        })),
      );
      idOf = await this.idsOfCodes(scope, [...named.keys()], db);
    }
    const idFor = (code: unknown) =>
      typeof code === 'string' && code
        ? (refId(code) ?? idOf.get(code) ?? null)
        : null;

    const policies = policyRows(plan, idFor, stamp);
    await insertPolicies(
      db,
      policies
        .filter((item) => item.isNew)
        .map((item) => ({
          tenantId,
          origin: 'IMPORT',
          createdAt: now,
          ...item.row,
        })),
    );
    await updatePolicies(
      db,
      tenantId,
      policies.filter((item) => !item.isNew).map((item) => item.row),
    );

    const applications = applicationRows(plan, idFor, importId, now);
    await insertApplications(
      db,
      applications
        .filter((item) => item.isNew)
        .map((item) => ({ tenantId, ...item.row })),
    );
    await updateApplications(
      db,
      tenantId,
      applications.filter((item) => !item.isNew).map((item) => item.row),
    );

    const touched = await this.idsOfCodes(scope, plan.touchedClients, db);
    await this.links.recomputeLinks(scope, [...touched.values()], now, db);
  }

  /**
   * Sheet 02 and the clients the other sheets name without a row: codes adopted by clients added
   * by hand, new and updated clients, and the link a client sheet gives its uploader.
   */
  private async writeClients(
    plan: SuccessPlan,
    tenantId: string,
    fresh: Record<string, unknown>,
    stamp: ImportStamp,
    now: Date,
    db: EntityManager,
  ): Promise<void> {
    // A client added by hand takes the code the file gives them on their policy
    for (const { clientCode, clientId } of plan.adoptions)
      await adoptCode(db, tenantId, clientId, clientCode);
    // MAN-8 + CUS-3: every column the sheet has is overwritten, and the phone is never touched
    const clientRows = plan.clients.map(({ clientCode, set }) => ({
      ...set,
      successCode: clientCode,
      ...stamp,
    }));
    await insertClients(
      db,
      plan.clients
        .filter((item) => item.isNew)
        .map((item) => ({
          ...fresh,
          ...item.set,
          successCode: item.clientCode,
          ...stamp,
        })),
    );
    await updateClients(
      db,
      tenantId,
      clientRows.filter((_, index) => !plan.clients[index].isNew),
    );
    // CUS-1: holders and applicants the file names without a 02_Clients row
    await insertClients(
      db,
      plan.implicitClients.map(({ clientCode, name }) => ({
        ...fresh,
        successCode: clientCode,
        name,
        nameNorm: normalizeName(name),
        ...stamp,
      })),
    );
    // CUS-4: the link a client sheet gives its uploader, added once
    for (const { clientCode, link } of plan.clients) {
      if (!link) continue;
      await addSheetLink(db, tenantId, clientCode, link, now);
    }
  }

  /**
   * Decided 11/12/2026 (owner): deletes the clients and policies one written client file created,
   * and what hangs only on them, so the uploader sends the file again. Records the file only
   * updated are kept; other clients the deleted policies named get their agent links again (CUS-4).
   */
  async removeImport(
    scope: Scope,
    committedAt: Date | null,
    now: Date,
    db: EntityManager,
    ids?: readonly string[],
  ): Promise<{ clients: number; policies: number; applications: number }> {
    const records = await importedRecords(db, scope.tenantId, {
      at: committedAt,
      ids,
    });
    const { applications, touched } = await deleteImportedRecords(
      db,
      scope.tenantId,
      records,
      this.tasks.get().releaseClientTasks,
    );
    await this.links.recomputeLinks(scope, touched, now, db);
    return {
      clients: records.clientIds.length,
      policies: records.policyIds.length,
      applications,
    };
  }

  /**
   * Decided 11/12/2026 (owner): what deleting these clients takes away, before anyone does: per
   * client and in total, with their own tasks and the leads that stay but are unlinked.
   */
  async toDelete(
    scope: Scope,
    which: { at?: Date | null; ids?: readonly string[] },
    page: { page: number; pageSize: number },
    db: EntityManager,
  ) {
    const { ids, items, ...totals } = await clientsToDelete(
      db,
      scope.tenantId,
      which,
      page,
    );
    // One transaction's connection: one statement at a time
    const tasks = await this.tasks
      .get()
      .taskCounts(db, scope.tenantId, 'client', ids);
    const leads = await linkedLeadCounts(db, scope.tenantId, ids);
    const sum = (counts: Map<string, number>) =>
      [...counts.values()].reduce((total, n) => total + n, 0);
    return {
      ...totals,
      tasks: sum(tasks),
      leads: sum(leads),
      items: items.map((item) => ({
        ...item,
        tasks: tasks.get(item.id) ?? 0,
        leads: leads.get(item.id) ?? 0,
      })),
    };
  }
}
