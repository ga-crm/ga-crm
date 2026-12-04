import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { userOr404 } from '../shared/user.access.js';
import type { User } from '../shared/user.entities.js';
import type { ListUsersQueryDto } from './user-directory.dto.js';
import { agentNames } from '../../agents/agents.api.js';
import { listUsers } from './user-directory.queries.js';

/** USER-7: the list of a GA's accounts and one account. */
@Injectable()
export class UserDirectoryService {
  constructor(private readonly tenantDb: TenantDb) {}

  /** TEN-3: a record of another tenant behaves exactly like a missing one (row-level security). */
  getById(scope: Scope, id: string, db?: EntityManager): Promise<User> {
    return this.tenantDb.run(scope, (tx) => userOr404(tx, scope, id), db);
  }

  list(
    scope: Scope,
    query: ListUsersQueryDto,
  ): Promise<{ items: User[]; total: number }> {
    return this.tenantDb.run(scope, (db) => listUsers(db, scope, query));
  }

  /** USER-7: the agent code is the bridge to the tree, so the list shows whether it leads anywhere. */
  async agentNames(
    scope: Scope,
    codes: string[],
  ): Promise<Map<string, string>> {
    if (codes.length === 0) return new Map();
    const rows = await this.tenantDb.run(scope, (db) =>
      agentNames(db, scope.tenantId, codes),
    );
    return new Map(rows.map((row) => [row.agent_code, row.name]));
  }
}
