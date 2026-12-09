import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ProductsService } from '../../products/products.api.js';
import type {
  LinkedLines,
  ProductMatcher,
} from '../../products/products.api.js';
import {
  linkLines,
  lockLinesNamed,
  namedProducts,
} from './product-link.queries.js';
import type { ProductLink } from './product-link.queries.js';

/**
 * Decided 09/12/2026 (owner): a catalogue file gives codes to the products customers already have.
 * The catalogue is shared by every GA (TENANT-5), so the lines of every GA are linked, in the
 * platform transaction that saved it; the rule is the one the product file import uses.
 */
@Injectable()
export class ProductLinkService implements OnModuleInit {
  constructor(private readonly products: ProductsService) {}

  onModuleInit(): void {
    this.products.onCatalogueSaved((db, match) => this.link(db, match));
  }

  private async link(
    db: EntityManager,
    match: ProductMatcher,
  ): Promise<LinkedLines[]> {
    // One link per type and name, however many codes their lines carry now
    const found = new Map<string, ProductLink>();
    for (const named of await namedProducts(db)) {
      const { productType: type, productName: name } = named;
      const code = match(named);
      if (code && code !== named.productCode)
        found.set(JSON.stringify([type, name]), { type, name, code });
    }
    const links = [...found.values()];
    if (links.length === 0) return [];
    await lockLinesNamed(db, links);
    const changed = await linkLines(db, links);
    const byTenant = new Map<string, number>();
    for (const { tenantId, lines } of changed)
      byTenant.set(tenantId, (byTenant.get(tenantId) ?? 0) + lines);
    return [...byTenant].map(([tenantId, lines]) => ({ tenantId, lines }));
  }
}
