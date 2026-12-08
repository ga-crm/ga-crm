import { normalizeName } from '../../../common/normalize.js';
import type { Product } from '../shared/product.entities.js';

/** A product as the insurer's files write it. */
export interface NamedProduct {
  productName?: string | null;
  productType?: string | null;
}
/** The catalogue's code of a product a file names, when it has exactly one. */
export type ProductMatcher = (named: NamedProduct) => string | undefined;
type Known = Pick<
  Product,
  'productCode' | 'productName' | 'productRole' | 'productType'
>;

const norm = (text: string | null | undefined) => normalizeName(text ?? '');

/** The one product left after keeping, at each step, those that pass when any does. */
function narrow(
  found: readonly Known[],
  ...steps: ((product: Known) => boolean)[]
): string | undefined {
  let left = found;
  for (const step of steps) {
    const kept = left.filter(step);
    if (kept.length > 0) left = kept;
  }
  return left.length === 1 ? left[0].productCode : undefined;
}

/**
 * Decided 09/12/2026 (owner): a product is known by its type and name (no marks, any case), since
 * one name may have a code as a main product and another as "song hành bảo vệ". A catalogue entry
 * with no type stands for every type of its name, unless the type has its own. Text that names no
 * type means the main product (PRD-6). Two products that fit equally well link nothing.
 */
export function productMatcher(products: readonly Known[]): ProductMatcher {
  const byName = new Map<string, Known[]>();
  for (const product of products) {
    const key = norm(product.productName);
    byName.set(key, [...(byName.get(key) ?? []), product]);
  }
  return ({ productName, productType }) => {
    const found = byName.get(norm(productName)) ?? [];
    const type = norm(productType);
    if (!type)
      return narrow(
        found,
        (product) => !!product.productType,
        (product) => product.productRole === 'Chính',
      );
    return narrow(
      found.filter(
        (product) => !product.productType || norm(product.productType) === type,
      ),
      (product) => !!product.productType,
    );
  };
}
