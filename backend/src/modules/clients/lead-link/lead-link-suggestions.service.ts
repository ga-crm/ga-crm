import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { LeadAccess } from '../../leads/leads.api.js';
import { ClientAccess } from '../shared/client.access.js';
import { todayInVietnam } from '../shared/client.rules.js';
import {
  seenApplications,
  seenPolicies,
  suggestionMatch,
} from './lead-link.queries.js';
import { linkScore } from './lead-link.rules.js';
import { suggestionCandidates } from './link-suggestions.queries.js';

/** LEAD-32: the clients a lead may have become, best first. */
@Injectable()
export class LeadLinkSuggestionsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly leadAccess: LeadAccess,
  ) {}

  /** LEAD-32: up to 5 suggestions, or up to 10 matches for a search; best first. */
  async suggestions(actor: Actor, id: string, q?: string) {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const lead = await this.leadAccess.requireWorkable(actor, id, db);
      // CUS-5: whose clients this person sees
      const reach = await this.access.reach(actor, db);
      const search = q?.trim();
      const match = suggestionMatch(actor, lead, search);
      const candidates = await suggestionCandidates(
        db,
        scope,
        reach,
        lead,
        match,
      );
      const ids = candidates.map((client) => client.id);
      const applications = await seenApplications(db, scope, reach, ids);
      const policies = await seenPolicies(db, scope, reach, ids);
      const today = todayInVietnam();
      const items = candidates
        .map((client) => {
          const own = applications.filter(
            (item) => item.clientId === client.id,
          );
          const { score, reasons } = linkScore(lead, client, own, today);
          return {
            clientId: client.id,
            name: client.name,
            gender: client.gender,
            score,
            reasons,
            policies: policies
              .filter((policy) =>
                policy.clients.some(
                  (link) => link.clientId === client.id && !link.endedAt,
                ),
              )
              .map((policy) => ({
                policyNo: policy.policyNo,
                status: policy.status,
              })),
            applications: own.map((item) => ({
              applicationNo: item.applicationNo,
              status: item.status,
              createdDate: item.createdDate,
            })),
          };
        })
        .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'vi'))
        .slice(0, search ? 10 : 5);
      return { items };
    });
  }
}
