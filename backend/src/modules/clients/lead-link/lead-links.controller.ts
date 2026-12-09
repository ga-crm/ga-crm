import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentActor, SESSION_COOKIE } from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import {
  ConvertLeadDto,
  LinkLeadDto,
  LinkSuggestionsQueryDto,
  UnlinkLeadDto,
} from './lead-link.dto.js';
import { LeadConvertService } from './lead-convert.service.js';
import { LeadLinkService } from './lead-link.service.js';
import { LeadLinkSuggestionsService } from './lead-link-suggestions.service.js';

/** Section 8.8 + 17.7: the lead routes that reach into the client book (LEAD-32). */
@ApiTags('Leads')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('leads')
export class LeadLinksController {
  constructor(
    private readonly links: LeadLinkService,
    private readonly suggested: LeadLinkSuggestionsService,
    private readonly converts: LeadConvertService,
  ) {}

  @Post(':id/convert')
  @ApiOperation({
    summary: 'Chốt lead và chuyển thành khách hàng',
    description:
      'Quyết định 10/12/2026: đặt "Đã chốt" với số hợp đồng, thêm khách hàng trên hợp đồng đó cho người phụ trách lead (MAN-1 đến MAN-3) và liên kết lead với khách (LEAD-32), trong một giao dịch. Lỗi: `lead_already_client`, `invalid_policy_no`, `invalid_client_code`, `client_code_exists`, `policy_exists`, `holder_exists`, `person_on_policy`, `agent_required`.',
  })
  @ApiParam({ name: 'id' })
  @ApiConflictResponse({ description: 'lead_already_client' })
  convert(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() dto: ConvertLeadDto,
  ) {
    return this.converts.convert(actor, id, dto);
  }

  @Get(':id/link-suggestions')
  @ApiOperation({
    summary: 'Gợi ý khách hàng để liên kết với lead',
    description:
      'LEAD-32. Tối đa 5 gợi ý theo điểm, hoặc 10 kết quả khi tìm `q`. Chỉ khách trong phạm vi của tư vấn viên được giao, chưa liên kết lead khác.',
  })
  @ApiParam({ name: 'id' })
  suggestions(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Query() query: LinkSuggestionsQueryDto,
  ) {
    return this.suggested.suggestions(actor, id, query.q);
  }

  @Post(':id/link')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Liên kết lead với khách hàng',
    description:
      'LEAD-32. Lead từ giai đoạn Đề xuất trở đi hoặc đã chốt. Người được giao lead thấy và sở hữu khách (CUS-4).',
  })
  @ApiParam({ name: 'id' })
  @ApiNoContentResponse()
  @ApiConflictResponse({
    description: 'client_already_linked, lead_not_linkable',
  })
  @ApiNotFoundResponse({ description: 'Khách / hồ sơ ngoài phạm vi' })
  async link(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() dto: LinkLeadDto,
  ): Promise<void> {
    await this.links.link(actor, id, dto);
  }

  @Delete(':id/link')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Hủy liên kết lead với khách hàng',
    description: 'LEAD-32: cần lý do, ghi kiểm toán UNLINK.',
  })
  @ApiParam({ name: 'id' })
  @ApiNoContentResponse()
  async unlink(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() dto: UnlinkLeadDto,
  ): Promise<void> {
    await this.links.unlink(actor, id, dto);
  }
}
