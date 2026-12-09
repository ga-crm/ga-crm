import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.api.js';
import { PlatformProductsController } from './catalog/platform-products.controller.js';
import { ProductCatalogService } from './catalog/product-catalog.service.js';
import { ProductsController } from './catalog/products.controller.js';
import { ProductsService } from './catalog/products.service.js';
import { ProductCodeRequestsController } from './code-requests/product-code-requests.controller.js';
import { ProductCodeRequestsService } from './code-requests/product-code-requests.service.js';

/**
 * TENANT-5: the shared catalogue; clients and leads read it, the platform console writes it.
 * Decided 10/12/2026: each GA's queue of codes its client files named that the catalogue lacks.
 */
@Module({
  imports: [NotificationsModule],
  controllers: [
    PlatformProductsController,
    ProductsController,
    ProductCodeRequestsController,
  ],
  providers: [
    ProductsService,
    ProductCatalogService,
    ProductCodeRequestsService,
  ],
  exports: [ProductsService, ProductCatalogService, ProductCodeRequestsService],
})
export class ProductsModule {}
