import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { sql } from '../../../core/persistence/fragment.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { ProductsService } from '../../products/products.api.js';
import { ClientAccess } from '../shared/client.access.js';
import {
  clientQuery,
  peopleSeen,
  policyQuery,
} from '../shared/client.queries.js';
import type { ListProductLinesQueryDto } from './product-line.dto.js';
import { productLinePage, productUsage } from './product-line.queries.js';
import { productLinePolicy } from './product-line.view.js';

/**
 * Decided 07/12/2026 (owner): the products page shows the products customers hold, matched with the
 * client list by policy number. Only policies the viewer sees (CUS-8); the holder's phone is masked
 * unless the viewer looks after them or is the GA director (PDP-3, 09/12/2026).
 */
@Injectable()
export class ProductLinesService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly products: ProductsService,
  ) {}

  /** Decided 09/12/2026 (owner): how many customers use each product, of the policies the viewer sees. */
  async usage(actor: Actor) {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => ({
      items: await productUsage(db, scope, await this.access.reach(actor, db)),
    }));
  }

  async list(actor: Actor, query: ListProductLinesQueryDto) {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const reach = await this.access.reach(actor, db);
      const page = await productLinePage(db, scope, reach, query);
      const ids = page.policies.map((item) => item.id);
      const policies = ids.length
        ? await policyQuery(
            db,
            scope,
            sql`p.id = ANY(${ids}::uuid[])`,
          ).getMany()
        : [];
      const policyById = new Map(policies.map((item) => [item.id, item]));
      const holderIds = policies.flatMap((item) => item.holderClientId ?? []);
      const holders = holderIds.length
        ? await clientQuery(
            db,
            scope,
            sql`c.id = ANY(${holderIds}::uuid[])`,
          ).getMany()
        : [];
      const holderById = new Map(holders.map((item) => [item.id, item]));
      const people = await peopleSeen(db, scope, reach, [
        ...new Set([
          ...holderIds,
          ...policies.flatMap((item) =>
            item.products.flatMap((line) => line.insuredClientId ?? []),
          ),
        ]),
      ]);
      const catalogue = await this.products.byCode(
        db,
        policies.flatMap((item) =>
          item.products.flatMap((line) => line.productCode ?? []),
        ),
      );
      const lookups = {
        personById: new Map(people.map((person) => [person.id, person])),
        catalogue,
        phoneOf: (id: string | null) => {
          const holder = id ? holderById.get(id) : undefined;
          return holder ? this.access.phoneOf(actor, holder) : null;
        },
        codeOf: (id: string | null) =>
          (id && holderById.get(id)?.successCode) || null,
        // Decided 10/12/2026 (owner): the row's edit action, for whoever may change the holder (CUS-6)
        canEdit: (id: string) => {
          const holder = holderById.get(id);
          return !!holder && this.access.mayEdit(actor, holder);
        },
      };
      return {
        items: page.policies.flatMap(({ id, places }) => {
          const policy = policyById.get(id);
          return policy ? [productLinePolicy(policy, places, lookups)] : [];
        }),
        page: query.page,
        pageSize: query.pageSize,
        total: page.total,
        lines: page.lines,
        activeLines: page.activeLines,
        types: page.types,
      };
    });
  }
}
