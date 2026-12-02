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
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { MentionQueryDto } from '../activity/lead-activity.dto.js';
import { AddSupporterDto, SupportRequestDto } from './lead-supporters.dto.js';
import { LeadSupportersService } from './lead-supporters.service.js';
import { SupportRequestsService } from './support-requests.service.js';

/** Decided 26/11/2026 and 29/11/2026: a lead's supporters, and asking for one. */
@ApiTags('Leads')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('leads')
export class LeadSupportersController {
  constructor(
    private readonly supporters: LeadSupportersService,
    private readonly requests: SupportRequestsService,
  ) {}

  @Get(':id/supporters/candidates')
  @ApiOperation({
    summary: 'Người có thể thêm làm người hỗ trợ',
    description:
      'Tối đa 10 người dùng đang hoạt động của GA, trừ người được giao và người đã hỗ trợ. Chỉ người phụ trách lead, người quản lý lead và quản lý tuyến của lead.',
  })
  supporterCandidates(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Query() query: MentionQueryDto,
  ) {
    return this.supporters.candidates(actor, id, query.q);
  }

  @Post(':id/supporters')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Thêm người hỗ trợ cho lead',
    description:
      'Người hỗ trợ xem được lead nhưng số điện thoại luôn được che (PDP-3) và không sửa được lead; được góp ý. Ghi lịch sử, kiểm toán và báo cho người được thêm.',
  })
  @ApiNoContentResponse()
  async addSupporter(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: AddSupporterDto,
  ): Promise<void> {
    await this.supporters.add(actor, id, dto.userId);
  }

  @Delete(':id/supporters/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Bỏ một người hỗ trợ, hoặc xin rời hỗ trợ',
    description:
      'Giám đốc GA và Quản trị viên bỏ người hỗ trợ. Người hỗ trợ tự rời thì thành yêu cầu chờ Giám đốc GA duyệt (`requested: true`); trong lúc chờ vẫn hỗ trợ như cũ. Giám đốc rời ngay.',
  })
  removeSupporter(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('userId', IdPipe) userId: string,
  ) {
    return this.supporters.remove(actor, id, userId);
  }

  @Post(':id/support-requests')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Yêu cầu người hỗ trợ cho lead',
    description:
      'Người đang làm lead gửi Giám đốc GA và Quản trị viên; họ chọn người hỗ trợ ở trang Duyệt yêu cầu. Đã có yêu cầu đang chờ thì trả về yêu cầu đó.',
  })
  requestSupport(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: SupportRequestDto,
  ) {
    return this.requests.requestSupport(actor, id, dto.reason);
  }
}
