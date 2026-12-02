import { Injectable } from '@nestjs/common';
import { forbidden } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { toProductView } from './product.view.js';
import { ProductsService } from './products.service.js';

/** The product page with the policies that carry the product, as the clients module answers it. */
export type ProductPageReader = (
  actor: Actor,
  code: string,
) => Promise<unknown>;

/** TENANT-5: the shared product catalogue as everyone in a GA reads it. */
@Injectable()
export class ProductCatalogService {
  private productPage?: ProductPageReader;

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly products: ProductsService,
  ) {}

  /**
   * TENANT-5 + CUS-8: the policies on the product page belong to the clients module, which depends
   * on this one; it registers here at start-up rather than being imported
   * (docs/kien-truc-backend.md, section 6.2).
   */
  onProductPage(reader: ProductPageReader): void {
    this.productPage = reader;
  }

  /** The products on sale, without the fit rules (fit_rule, trigger_event). */
  async shown(actor: Actor) {
    if (!actor.tenantId) throw forbidden();
    return this.tenantDb.run({ tenantId: actor.tenantId }, async (db) => ({
      items: (await this.products.shown(db)).map(toProductView),
    }));
  }

  /** A product and the policies in the viewer's scope that carry it. */
  product(actor: Actor, code: string): Promise<unknown> {
    if (!this.productPage)
      throw new Error('The clients module has not registered the product page');
    return this.productPage(actor, code);
  }
}
