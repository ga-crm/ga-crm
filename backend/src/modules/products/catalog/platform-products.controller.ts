import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentActor,
  RequireRoles,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { sendXlsx, XLSX_MIME } from '../../../common/xlsx.js';
import {
  CATEGORY_TEMPLATE_NAME,
  categoryTemplate,
} from './product-template.util.js';
import { SaveProductsDto, UpdateProductDto } from './products.dto.js';
import { ProductsService } from './products.service.js';

/**
 * TENANT-5: the Platform Admin keeps the product catalogue every GA shares. Decided 30/11/2026: a GA
 * director has the same rights over it (add, edit, hide, load file 11_Products).
 */
@ApiTags('Platform')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({
  description: 'forbidden: chỉ Quản trị nền tảng hoặc Giám đốc GA',
})
@RequireRoles(Role.PlatformAdmin, Role.GAD)
@Controller('platform/products')
export class PlatformProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @ApiOperation({ summary: 'Danh mục sản phẩm (cả sản phẩm đã ẩn)' })
  async list() {
    return { items: await this.products.listAll() };
  }

  @Get('template.xlsx')
  @ApiOperation({ summary: 'File mẫu mã và loại sản phẩm để nhập (IMP-11)' })
  @ApiProduces(XLSX_MIME)
  async template(@Res() res: Response): Promise<void> {
    sendXlsx(res, CATEGORY_TEMPLATE_NAME, await categoryTemplate());
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Thêm / cập nhật sản phẩm theo mã (form hoặc file 11_Products)',
    description:
      'rows 1-500, upsert theo productCode. Có kiểm toán (IMPORT products khi fromFile).',
  })
  save(@CurrentActor() actor: Actor, @Body() dto: SaveProductsDto) {
    return this.products.save(actor, dto);
  }

  @Patch(':code')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Ẩn / hiện sản phẩm' })
  @ApiNoContentResponse()
  async update(
    @CurrentActor() actor: Actor,
    @Param('code') code: string,
    @Body() dto: UpdateProductDto,
  ): Promise<void> {
    await this.products.setActive(actor, code, dto.active);
  }
}
