import {
  Body,
  Controller,
  Delete,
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
import { ClientFamilyService } from './client-family.service.js';
import {
  FamilyInputDto,
  FamilyLeadDto,
  FamilyUpdateDto,
} from './family.dto.js';

/** Section 17.8: the family of a client (FAM-2 to FAM-8). */
@ApiTags('Clients')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({
  description: 'forbidden: Marketing và Admin không có sổ khách hàng (CUS-5)',
})
@Controller('clients')
export class ClientFamilyController {
  constructor(private readonly family: ClientFamilyService) {}

  @Post(':clientId/family')
  @ApiOperation({
    summary: 'Thêm người thân hoặc gắn nhãn quan hệ với khách khác',
    description:
      'FAM-2 đến FAM-4, FAM-8. Gửi `relatedClientCode` (khách có sẵn) hoặc `fullName` (người thân chưa là khách), không gửi cả hai.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiCreatedResponse({ description: '{ id }' })
  @ApiConflictResponse({ description: 'already_client' })
  @ApiNotFoundResponse({ description: 'Khách liên quan ngoài phạm vi' })
  addFamily(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Body() dto: FamilyInputDto,
  ) {
    return this.family.addFamily(actor, clientId, dto);
  }

  @Patch(':clientId/family/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Sửa quan hệ hoặc thông tin người thân',
    description:
      'FAM-2: sửa từ phía khách bên kia thì lưu quan hệ ngược. Trường vắng giữ nguyên, null là xóa.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiNoContentResponse()
  async updateFamily(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Param('id') id: string,
    @Body() dto: FamilyUpdateDto,
  ): Promise<void> {
    await this.family.updateFamily(actor, clientId, id, dto);
  }

  @Delete(':clientId/family/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Xóa quan hệ gia đình', description: 'FAM-8.' })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiNoContentResponse()
  async removeFamily(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Param('id') id: string,
  ): Promise<void> {
    await this.family.removeFamily(actor, clientId, id);
  }

  @Post(':clientId/family/:id/lead')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Tạo lead từ người thân, hoặc liên kết lead đã có',
    description:
      'FAM-6. `{leadId}` liên kết lead người gọi thấy; `{create:{phone, consent}}` tạo lead mới (nguồn Giới thiệu).',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  familyLead(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Param('id') id: string,
    @Body() dto: FamilyLeadDto,
  ) {
    return this.family.familyLead(actor, clientId, id, dto);
  }
}
