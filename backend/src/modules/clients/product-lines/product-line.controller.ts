import { Controller, Get, Query, Res } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentActor,
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { sendXlsx, XLSX_MIME } from '../../../common/xlsx.js';
import { PRODUCT_TEMPLATE_NAME, productTemplate } from './product-file.util.js';
import { ListProductLinesQueryDto } from './product-line.dto.js';
import { ProductLinesService } from './product-line.service.js';

/** Registered before the controller of `clients/:id`, so this path wins. */
@ApiTags('Clients')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden: không có sổ khách' })
@Controller('clients/product-lines')
export class ProductLinesController {
  constructor(private readonly lines: ProductLinesService) {}

  @Get()
  @ApiOperation({
    summary: 'Sản phẩm khách đang có, gom theo hợp đồng',
    description:
      'Phân trang theo hợp đồng trong phạm vi người xem; mỗi hợp đồng kèm các sản phẩm khớp bộ lọc. `types` là các loại sản phẩm đang có. Số điện thoại bị che trừ khách mình phụ trách (PDP-3).',
  })
  list(@CurrentActor() actor: Actor, @Query() query: ListProductLinesQueryDto) {
    return this.lines.list(actor, query);
  }

  @Get('usage')
  @ApiOperation({
    summary: 'Mỗi sản phẩm trong danh mục đang có bao nhiêu khách dùng',
    description:
      'Theo mã sản phẩm, trong phạm vi người xem: số bên mua bảo hiểm và số sản phẩm đang hiệu lực.',
  })
  usage(@CurrentActor() actor: Actor) {
    return this.lines.usage(actor);
  }

  @Get('template.xlsx')
  @RequirePermissions(Permission.ImportsUpload)
  @ApiOperation({ summary: 'File mẫu sản phẩm để nhập (IMP-11)' })
  @ApiProduces(XLSX_MIME)
  async template(@Res() res: Response): Promise<void> {
    sendXlsx(res, PRODUCT_TEMPLATE_NAME, await productTemplate());
  }
}
