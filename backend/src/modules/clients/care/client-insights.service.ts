import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { ProductsService } from '../../products/products.api.js';
import { familyLinksOf } from '../family/family.queries.js';
import type { FamilyEntry } from '../family/family.rules.js';
import { LeadLinkService } from '../lead-link/lead-link.service.js';
import { ClientAccess } from '../shared/client.access.js';
import type { Client, Policy } from '../shared/client.entities.js';
import { policiesNaming, visiblePolicies } from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';
import { todayInVietnam } from '../shared/client.rules.js';
import { userNames } from '../../users/users.api.js';
import {
  clientComments,
  clientHistory,
  clientNotes,
  clientsWithIds,
  seenClientIds,
} from './care.queries.js';
import { signals } from './care-signals.rules.js';
import {
  commentViews,
  historyViews,
  noteViews,
} from './client-insights.view.js';
import { coverage, onPolicy } from './coverage.rules.js';
import { ImportFilesService } from './import-files.service.js';
import {
  completeEntries,
  familyEntries,
  peopleOnPolicies,
} from './family-tab.rules.js';

/**
 * Sections 10.9-10.11 and NOTE-1: what the client page shows beyond the record: family, coverage,
 * care opportunities, notes, comments and the change history.
 */
@Injectable()
export class ClientInsightsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly leadLinks: LeadLinkService,
    private readonly products: ProductsService,
    private readonly importFiles: ImportFilesService,
  ) {}

  /** FAM-1 + COV-5 + section 10.11 + NOTE-1: what the client page shows beyond the record. */
  async insights(actor: Actor, clientId: string) {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const { reach, client } = await this.access.seenClient(
        actor,
        scope,
        clientId,
        db,
      );

      const { policies, mine, family } = await this.familyOf(
        db,
        scope,
        reach,
        clientId,
      );
      const rows = await this.coverageOf(
        db,
        policies,
        clientId,
        client,
        family,
      );
      const notes = await clientNotes(db, scope, clientId);
      // CMT-5: comments on the client, oldest first like on a lead (CMT-1)
      const comments = await clientComments(db, scope, clientId);
      const history = await clientHistory(db, scope, clientId, mine);
      const userIds = [
        ...notes.flatMap((note) => note.createdBy ?? []),
        ...history.map((item) => item.changedBy),
        ...comments.flatMap((item) => [
          item.authorUserId,
          ...(item.mentions ?? []),
        ]),
      ];
      const files = await this.importFiles.fileNames(db, scope, [
        ...new Set(history.flatMap((item) => item.importId ?? [])),
      ]);
      const fileOf = new Map(files.map((file) => [file.id, file.file_name]));
      const users = await userNames(db, scope.tenantId, [...new Set(userIds)]);

      return {
        // LEAD-34
        linkedLead: await this.leadLinks.linkedLead(actor, clientId, db),
        family,
        coverage: rows,
        signals: signals({
          client,
          policies: mine,
          coverage: rows,
          family,
          today: todayInVietnam(),
        }),
        // NOTE-1: notes and contacts in one timeline, newest first
        notes: noteViews(notes),
        comments: commentViews(comments),
        // CUS-15 "Lịch sử"
        history: historyViews(history, fileOf),
        userNames: Object.fromEntries(
          users.map((user) => [user.id, user.name]),
        ),
      };
    });
  }

  /**
   * FAM-1: the policies the person sees of the client and their family, the client's own among
   * them, and the family tab.
   */
  private async familyOf(
    db: EntityManager,
    scope: Scope,
    reach: Reach,
    clientId: string,
  ): Promise<{ policies: Policy[]; mine: Policy[]; family: FamilyEntry[] }> {
    const links = await familyLinksOf(db, scope, clientId);
    const linkedIds = links.flatMap((link) =>
      link.clientId === clientId ? (link.relatedClientId ?? []) : link.clientId,
    );
    const policies = await visiblePolicies(
      db,
      scope,
      reach,
      policiesNaming([clientId, ...linkedIds]),
    );
    const mine = policies.filter((policy) => onPolicy(policy, clientId));

    const fromPolicy = peopleOnPolicies(mine, clientId);

    // Which people are clients, and which of them this person may open
    const ids = [
      ...new Set([
        ...linkedIds,
        ...[...fromPolicy.keys()].filter((key) => !key.startsWith('name:')),
      ]),
    ];
    const records = await clientsWithIds(db, scope, ids);
    const visible = await seenClientIds(db, scope, reach, ids);
    const recordOf = new Map(records.map((record) => [record.id, record]));
    const canOpen = new Set(visible.map((record) => record.id));

    const entries = familyEntries(links, clientId, canOpen, fromPolicy);
    completeEntries(entries, recordOf, canOpen, fromPolicy, mine);

    const family = [...entries.values()];
    return { policies, mine, family };
  }

  /** COV-5: the coverage table of the client and their family. */
  private async coverageOf(
    db: EntityManager,
    policies: readonly Policy[],
    clientId: string,
    client: Client,
    family: readonly FamilyEntry[],
  ) {
    // COV-3: the catalogue's category decides the group when the product is in it (TENANT-5)
    const catalogue = await this.products.byCode(
      db,
      policies.flatMap((policy) =>
        policy.products.flatMap((product) => product.productCode ?? []),
      ),
    );
    return coverage(
      policies.map((policy) => ({
        ...policy,
        products: policy.products.map((product) => ({
          ...product,
          category: catalogue.get(product.productCode ?? '')?.category,
        })),
      })),
      [
        { key: clientId, name: client.name, clientId },
        ...family.map((entry) => ({
          key: entry.key,
          name: entry.name,
          clientId: entry.clientId,
        })),
      ],
    );
  }
}
