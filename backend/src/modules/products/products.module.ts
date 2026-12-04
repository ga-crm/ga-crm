import { Module } from '@nestjs/common';
import { PlatformProductsController } from './catalog/platform-products.controller.js';
import { ProductCatalogService } from './catalog/product-catalog.service.js';
import { ProductsController } from './catalog/products.controller.js';
import { ProductsService } from './catalog/products.service.js';

/** TENANT-5: the shared catalogue; clients and leads read it, the platform console writes it. */
@Module({
  controllers: [PlatformProductsController, ProductsController],
  providers: [ProductsService, ProductCatalogService],
  exports: [ProductsService, ProductCatalogService],
})
export class ProductsModule {}
