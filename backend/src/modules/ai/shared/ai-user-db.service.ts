import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { forbidden } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { pinUser } from './ai-user.queries.js';

/**
 * AI-7: conversations, memories and preferences are their owner's alone. Every query on them runs
 * in a transaction pinned to the GA and to the user, for the RESTRICTIVE policy on `app_user()`,
 * so nobody else, the GA director included, reaches them.
 */
@Injectable()
export class AiUserDb {
  constructor(private readonly tenantDb: TenantDb) {}

  scopeOf(actor: Actor): Scope {
    if (!actor.tenantId) throw forbidden();
    return { tenantId: actor.tenantId };
  }

  run<T>(
    actor: Actor,
    work: (db: EntityManager, scope: Scope) => Promise<T>,
  ): Promise<T> {
    const scope = this.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      await pinUser(db, actor.id);
      return work(db, scope);
    });
  }
}
