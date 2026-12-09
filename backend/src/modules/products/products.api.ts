/**
 * The face of the products module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module.
 */
export { ProductCatalogService } from './catalog/product-catalog.service.js';
export type { ProductPageReader } from './catalog/product-catalog.service.js';
export type { ProductMatcher } from './catalog/product-match.rules.js';
export { toProductView } from './catalog/product.view.js';
export { ProductsService } from './catalog/products.service.js';
export type { LinkedLines } from './catalog/products.service.js';
export { ProductCodeRequestsService } from './code-requests/product-code-requests.service.js';
export type { ProductCodeSeen } from './code-requests/product-code-requests.rules.js';
export { PRODUCT_KEY, PRODUCT_ROLES } from './shared/product.constants.js';
export { ProductsModule } from './products.module.js';
