import type { Product } from '../shared/product.entities.js';

/** What a GA user sees of a product: no matching rules (section 19.9 keeps those for later). */
export type ProductView = Pick<
  Product,
  | 'productCode'
  | 'productName'
  | 'productRole'
  | 'productType'
  | 'category'
  | 'minEntryAge'
  | 'maxEntryAge'
  | 'maxCoverAge'
  | 'gender'
  | 'waitingPeriod'
  | 'keyBenefits'
  | 'active'
>;

export const toProductView = (product: Product): ProductView => ({
  productCode: product.productCode,
  productName: product.productName,
  productRole: product.productRole,
  productType: product.productType,
  category: product.category,
  minEntryAge: product.minEntryAge,
  maxEntryAge: product.maxEntryAge,
  maxCoverAge: product.maxCoverAge,
  gender: product.gender,
  waitingPeriod: product.waitingPeriod,
  keyBenefits: product.keyBenefits,
  active: product.active,
});
