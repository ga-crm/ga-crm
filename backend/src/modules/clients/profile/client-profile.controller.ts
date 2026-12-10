import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { ClientInsightsService } from '../care/client-insights.service.js';
import { ClientRecordsService } from '../records/client-records.service.js';
import { ClientFieldsDto, CreateClientDto } from './client.dto.js';
import { ClientDetailService } from './client-detail.service.js';
import { ClientProfileService } from './client-profile.service.js';
import { ClientRemovalService } from './client-removal.service.js';

/** Section 17.8: a client added by hand, the client page and its edits. Who sees what is decided by the service (CUS-5, CUS-8). */
@ApiTags('Clients')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({
  description: 'forbidden: Marketing và Admin không có sổ khách hàng (CUS-5)',
})
@Controller('clients')
export class ClientProfileController {
  constructor(
    private readonly profile: ClientProfileService,
    private readonly details: ClientDetailService,
    private readonly insights: ClientInsightsService,
    private readonly records: ClientRecordsService,
    private readonly removals: ClientRemovalService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Thêm khách hàng bằng tay, có thể kèm hợp đồng',
    description:
      'MAN-1 đến MAN-5. Mã khách hàng đúng 10 chữ số. Khách và hợp đồng lưu cùng một transaction.',
  })
  @ApiCreatedResponse({ description: '{ id }' })
  @ApiConflictResponse({
    description:
      'invalid_policy_no, policy_not_yours (hợp đồng ngoài phạm vi), holder_exists, person_on_policy',
  })
  create(@CurrentActor() actor: Actor, @Body() dto: CreateClientDto) {
    return this.profile.create(actor, dto);
  }

  @Get(':clientId')
  @ApiOperation({
    summary:
      'Chi tiết khách hàng, hợp đồng, gia đình, quyền lợi, cơ hội chăm sóc',
    description:
      'Ghi kiểm toán VIEW_CLIENT (CUS-9). Gia đình FAM-1, quyền lợi COV-1 đến COV-5, tín hiệu mục 10.11, ghi chú NOTE-1.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiNotFoundResponse({
    description: 'not_found (kể cả khách ngoài phạm vi hoặc GA khác)',
  })
  async detail(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
  ) {
    const detail = await this.details.detail(actor, clientId);
    return {
      ...detail,
      ...(await this.insights.insights(actor, clientId)),
      // Decided 26/11/2026: care records and referrals entered by hand
      ...(await this.records.forClient(actor, clientId)),
    };
  }

  @Patch(':clientId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Sửa thông tin khách hàng',
    description:
      'MAN-6. Người sở hữu khách và Chủ GA. Trường vắng giữ nguyên, null là xóa.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiNoContentResponse()
  async update(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Body() dto: ClientFieldsDto,
  ): Promise<void> {
    await this.profile.update(actor, clientId, dto);
  }

  @Get(':clientId/removal')
  @ApiOperation({
    summary: 'Dữ liệu sẽ mất khi xóa khách hàng',
    description:
      'Quyết định 11/12/2026: số hợp đồng, hồ sơ yêu cầu bảo hiểm, ghi chú, việc sẽ bị xóa cùng khách và số lead sẽ bị bỏ liên kết. Chỉ Giám đốc GA và Admin.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiNotFoundResponse()
  removal(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
  ) {
    return this.removals.impact(actor, clientId);
  }

  @Delete(':clientId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Xóa hẳn khách hàng',
    description:
      'Quyết định 11/12/2026: xóa khách cùng mọi hợp đồng khách là bên mua hoặc người được bảo hiểm chính, hồ sơ yêu cầu bảo hiểm, quan hệ gia đình, ghi chú, góp ý và việc. Lead liên kết được giữ và bỏ liên kết. Không hoàn tác được. Chỉ Giám đốc GA và Admin.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  async remove(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
  ): Promise<void> {
    await this.removals.remove(actor, clientId);
  }
}
