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
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe, PageQueryDto } from '../../../common/pagination.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { DeleteLeadDto, MergeLeadsDto } from './lead-removal.dto.js';
import { LeadMergeService } from './lead-merge.service.js';
import { LeadRemovalService } from './lead-removal.service.js';

/** Section 17.7: the bin, deleting, restoring and merging leads (LEAD-40, LEAD-41, PDP-6). */
@ApiTags('Leads')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('leads')
export class LeadRemovalController {
  constructor(
    private readonly removal: LeadRemovalService,
    private readonly merging: LeadMergeService,
  ) {}

  @Get('deleted')
  @RequirePermissions(Permission.LeadsManage)
  @ApiOperation({
    summary: 'Lead đã xóa trong 30 ngày (LEAD-40)',
    description: 'Mới nhất trước; khôi phục được trừ lead đã gộp.',
  })
  deleted(@CurrentActor() actor: Actor, @Query() query: PageQueryDto) {
    return this.removal.deleted(actor, query);
  }

  @Post('merge')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(Permission.LeadsManage)
  @ApiOperation({
    summary: 'Gộp hai lead (LEAD-41)',
    description:
      '`mergeId` gộp vào `keepId`: ghi chú, liên hệ, việc, góp ý, lịch sử, chiến dịch chuyển sang; lead kia vào thùng rác (không khôi phục). Lỗi: `lead_merge_conflict`.',
  })
  @ApiNoContentResponse()
  async merge(
    @CurrentActor() actor: Actor,
    @Body() dto: MergeLeadsDto,
  ): Promise<void> {
    await this.merging.merge(actor, dto.keepId, dto.mergeId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(Permission.LeadsManage)
  @ApiOperation({
    summary: 'Xóa lead (LEAD-40, PDP-6)',
    description:
      '`SOFT`: vào thùng rác, khôi phục trong 30 ngày. `PDP`: xóa vĩnh viễn thông tin cá nhân theo yêu cầu của khách, giữ thống kê ẩn danh. Có audit.',
  })
  @ApiNoContentResponse()
  async remove(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: DeleteLeadDto,
  ): Promise<void> {
    await this.removal.remove(actor, id, dto);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(Permission.LeadsManage)
  @ApiOperation({
    summary: 'Khôi phục lead đã xóa (LEAD-40)',
    description: 'Trong 30 ngày. Lỗi: `lead_not_restorable`, `phone_exists`.',
  })
  @ApiNoContentResponse()
  async restore(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
  ): Promise<void> {
    await this.removal.restore(actor, id);
  }
}
