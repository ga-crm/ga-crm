import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { forbidden } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { UserDepartureService } from '../../users/users.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import {
  departedWork,
  openLeadsByCode,
} from '../shared/lead-people.queries.js';

/** Open question 12e: the work of people who have left, waiting to be given to someone else. */
@Injectable()
export class DepartedLeadsService implements OnModuleInit {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly departure: UserDepartureService,
  ) {}

  /** Open question 12e: users asks how many open leads someone leaving still holds (6.2). */
  onModuleInit(): void {
    this.departure.onOpenLeads(openLeadsByCode);
  }

  /**
   * Open question 12e (decided 14/11/2026): who has left with work still in their name, for the
   * reminder "còn N lead / khách của người đã nghỉ". Open leads as in LEAD-23; clients they own.
   */
  async departedWork(actor: Actor) {
    const scope = this.leadAccess.scopeOf(actor);
    if (!this.leadAccess.manages(actor)) throw forbidden();
    const rows = await this.tenantDb.run(scope, async (db) => {
      const departed = await departedWork(db, scope);
      // The clients each one owns, counted by the clients module
      const owned =
        departed.length > 0
          ? await this.departure.ownedClients(
              db,
              scope.tenantId,
              departed.map((row) => row.agent_code),
            )
          : new Map<string, number>();
      return departed.map((row) => ({
        ...row,
        clients: owned.get(row.agent_code) ?? 0,
      }));
    });
    const items = rows
      .filter((row) => row.leads > 0 || row.clients > 0)
      .sort((a, b) => b.leads - a.leads || b.clients - a.clients)
      .map((row) => ({
        agentCode: row.agent_code,
        name: row.name,
        status: row.status,
        openLeads: row.leads,
        clients: row.clients,
      }));
    return {
      items,
      openLeads: items.reduce((sum, item) => sum + item.openLeads, 0),
      clients: items.reduce((sum, item) => sum + item.clients, 0),
    };
  }
}
