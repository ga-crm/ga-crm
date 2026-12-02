import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { notFound } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { hasClientBook } from '../../access/access.api.js';
import {
  ProductCatalogService,
  ProductsService,
  toProductView,
} from '../../products/products.api.js';
import { ClientAccess } from '../shared/client.access.js';
import { peopleSeen } from '../shared/client.queries.js';
import { isActiveStatus } from '../shared/client-links.rules.js';
import { peopleOn } from '../shared/client.rules.js';
import { policiesWithProduct } from './policy.queries.js';

/**
 * TENANT-5: the product page shows the policies in the viewer's scope that carry the product. The
 * page belongs to the products module, which knows nothing of policies; this module answers it
 * through the hook that module declares (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class ProductPoliciesService implements OnModuleInit {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly products: ProductsService,
    private readonly catalog: ProductCatalogService,
  ) {}

  onModuleInit(): void {
    this.catalog.onProductPage((actor, code) => this.product(actor, code));
  }

  /**
   * TENANT-5: a product of the catalogue and, for someone with a client book, the policies in their
   * scope (CUS-8) that carry it, each with the people on it. Marketing and Admin see the product only.
   */
  async product(actor: Actor, code: string) {
    const scope = this.access.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => {
      const product = (await this.products.byCode(db, [code])).get(code);
      if (!product) throw notFound();
      // Someone without a client book sees the product without policies (CUS-5)
      if (!hasClientBook(actor))
        return { product: toProductView(product), policies: null };
      const reach = await this.access.reach(actor, db);
      const policies = await policiesWithProduct(db, scope, reach, code);
      const ids = [
        ...new Set(policies.flatMap((policy) => [...peopleOn(policy).keys()])),
      ];
      const people = await peopleSeen(db, scope, reach, ids);
      const personById = new Map(people.map((person) => [person.id, person]));
      return {
        product: toProductView(product),
        policies: policies.map((policy) => ({
          policyNo: policy.policyNo,
          status: policy.status,
          active: isActiveStatus(policy.status),
          effectiveDate: policy.effectiveDate,
          people: [...peopleOn(policy)].map(([id, roles]) => ({
            clientId: personById.get(id)?.seen ? id : null,
            name: personById.get(id)?.name ?? '',
            roles: [...roles],
          })),
          // The lines of this product: who it insures and for how much
          lines: policy.products
            .filter((line) => line.productCode === code)
            .map((line) => ({
              insuredName: line.insuredClientId
                ? (personById.get(line.insuredClientId)?.name ??
                  line.insuredName ??
                  null)
                : (line.insuredName ?? policy.insuredName),
              sumAssuredVnd: line.sumAssuredVnd ?? null,
              annualPremiumVnd: line.annualPremiumVnd ?? null,
            })),
        })),
      };
    });
  }
}
