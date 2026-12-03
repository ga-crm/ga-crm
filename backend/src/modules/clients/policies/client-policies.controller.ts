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
import { CreatePolicyDto, PolicyFieldsDto } from './policy.dto.js';
import { PolicyContactService } from './policy-contact.service.js';
import { PolicyCreateService } from './policy-create.service.js';
import { PolicyUpdateService } from './policy-update.service.js';

/** Section 17.8: the policies of a client entered by hand (POL-1 to POL-7), and the audited contact address. */
@ApiTags('Clients')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({
  description: 'forbidden: Marketing và Admin không có sổ khách hàng (CUS-5)',
})
@Controller('clients')
export class ClientPoliciesController {
  constructor(
    private readonly creation: PolicyCreateService,
    private readonly changes: PolicyUpdateService,
    private readonly contact: PolicyContactService,
  ) {}

  @Post(':clientId/policies')
  @ApiOperation({
    summary: 'Thêm hợp đồng bằng tay',
    description:
      'POL-1 đến POL-3. Đại lý phục vụ 100%; chương trình chỉ chọn từ danh mục.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiConflictResponse({ description: 'policy_exists, program_repeated' })
  addPolicy(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Body() dto: CreatePolicyDto,
  ) {
    return this.creation.addPolicy(actor, clientId, dto);
  }

  @Patch(':clientId/policies/:policyNo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Sửa hợp đồng',
    description:
      'POL-4. Thay toàn bộ chương trình khi gửi `products`. Không đổi số HĐBH và đại lý phục vụ.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiParam({ name: 'policyNo', example: '000000001' })
  @ApiNoContentResponse()
  async updatePolicy(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Param('policyNo') policyNo: string,
    @Body() dto: PolicyFieldsDto,
  ): Promise<void> {
    await this.changes.updatePolicy(actor, clientId, policyNo, dto);
  }

  @Get(':clientId/policies/:policyNo/contact-address')
  @ApiOperation({
    summary: 'Xem địa chỉ liên hệ của hợp đồng',
    description:
      'Dữ liệu cá nhân, không trả cùng hợp đồng. Mỗi lần xem ghi kiểm toán VIEW_CLIENT (entity policy). Cùng phạm vi như xem khách hàng (CUS-5, CUS-8).',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiParam({ name: 'policyNo', example: '000000001' })
  @ApiNotFoundResponse({
    description: 'not_found (kể cả hợp đồng ngoài phạm vi hoặc GA khác)',
  })
  contactAddress(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Param('policyNo') policyNo: string,
  ): Promise<{ contactAddress: string | null }> {
    return this.contact.contactAddress(actor, clientId, policyNo);
  }

  @Delete(':clientId/policies/:policyNo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Xóa hợp đồng nhập tay sai',
    description:
      'POL-7: chỉ hợp đồng nhập tay, chưa được file Success ghi vào, trong 7 ngày sau khi nhập; người sửa được khách hàng. Lỗi: `policy_not_deletable`.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiParam({ name: 'policyNo', example: '000000001' })
  @ApiNoContentResponse()
  async deletePolicy(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Param('policyNo') policyNo: string,
  ): Promise<void> {
    await this.changes.deletePolicy(actor, clientId, policyNo);
  }
}
