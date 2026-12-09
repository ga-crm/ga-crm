import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import {
  DecideProductCodeDto,
  ListProductCodeRequestsDto,
} from './product-code-requests.dto.js';
import { ProductCodeRequestsService } from './product-code-requests.service.js';

/** Decided 09/12/2026: "Mã sản phẩm chờ duyệt", for the GA director and Admin. */
@ApiTags('Products')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden: cần quyền products.review' })
@RequirePermissions(Permission.ProductsReview)
@Controller('product-code-requests')
export class ProductCodeRequestsController {
  constructor(private readonly requests: ProductCodeRequestsService) {}

  @Get()
  @ApiOperation({
    summary: 'Mã sản phẩm chờ duyệt của GA',
    description:
      'Mã file khách hàng dùng mà danh mục chưa có (NEW), hoặc có nhưng khác tên / loại (DIFFERENT). Mã NEW mà GA khác đã thêm vào danh mục thì không còn chờ.',
  })
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListProductCodeRequestsDto,
  ) {
    return this.requests.list(actor, query.status);
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Duyệt một mã',
    description:
      'ADD: thêm vào danh mục chung ở trạng thái Nháp. MERGE: gộp vào mã đã có (mã này thành mã phụ, ẩn). SKIP: bỏ qua, danh mục giữ nguyên. Có kiểm toán.',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'request_decided' })
  @ApiBadRequestResponse({ description: 'invalid_input | unknown_product' })
  async decide(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() dto: DecideProductCodeDto,
  ): Promise<void> {
    await this.requests.decide(actor, id, dto);
  }
}
