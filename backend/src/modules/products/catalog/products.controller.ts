import { Controller, Get, Param } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { ProductCatalogService } from './product-catalog.service.js';

/** TENANT-5: the shared product catalogue as everyone in a GA reads it. */
@ApiTags('Products')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('products')
export class ProductsController {
  constructor(private readonly catalog: ProductCatalogService) {}

  @Get()
  @ApiOperation({
    summary: 'Danh mục sản phẩm đang bán (dùng chung mọi GA)',
    description: 'Không có quy tắc phù hợp (fit_rule, trigger_event).',
  })
  list(@CurrentActor() actor: Actor) {
    return this.catalog.shown(actor);
  }

  @Get(':code')
  @ApiOperation({
    summary:
      'Một sản phẩm và các hợp đồng có sản phẩm này trong phạm vi người xem',
    description:
      'policies là null với Marketing và Admin (không có sổ khách hàng, CUS-5).',
  })
  @ApiParam({ name: 'code', example: 'P001' })
  product(@CurrentActor() actor: Actor, @Param('code') code: string) {
    return this.catalog.product(actor, code);
  }
}
