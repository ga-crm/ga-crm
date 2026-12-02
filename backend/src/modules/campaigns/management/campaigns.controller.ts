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
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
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
import type { Actor } from '../../../common/rbac.js';
import {
  CampaignFieldsDto,
  CreateCampaignDto,
  ListCampaignsQueryDto,
} from './campaign.dto.js';
import { CampaignDetailService } from './campaign-detail.service.js';
import { CampaignsService } from './campaigns.service.js';

/** Section 17.9: campaigns and seminars. Writes need campaigns.manage (CMP-5). */
@ApiTags('Campaigns')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('campaigns')
export class CampaignsController {
  constructor(
    private readonly campaigns: CampaignsService,
    private readonly details: CampaignDetailService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Danh sách chiến dịch, kèm số lead',
    description:
      'CMP-5: ai thấy lead đều xem được. Số lead tính trên lead người gọi thấy (LEAD-6).',
  })
  list(@CurrentActor() actor: Actor, @Query() query: ListCampaignsQueryDto) {
    return this.campaigns.list(actor, query);
  }

  @Get('owners')
  @ApiOperation({
    summary: 'Người có thể phụ trách chiến dịch',
    description: 'Người dùng đang hoạt động của GA. Cần campaigns.manage.',
  })
  owners(@CurrentActor() actor: Actor) {
    return this.campaigns.owners(actor);
  }

  @Post()
  @ApiOperation({ summary: 'Tạo chiến dịch', description: 'CMP-1, CMP-5.' })
  @ApiCreatedResponse({ description: '{ id }' })
  @ApiConflictResponse({ description: 'campaign_exists' })
  create(@CurrentActor() actor: Actor, @Body() dto: CreateCampaignDto) {
    return this.campaigns.create(actor, dto);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Trang chiến dịch: số liệu và người tham dự hội thảo',
    description: 'CMP-3, CMP-2.',
  })
  @ApiParam({ name: 'id' })
  @ApiNotFoundResponse()
  detail(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.details.detail(actor, id);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Sửa chiến dịch',
    description:
      'CMP-1. Trường vắng giữ nguyên, null là xóa. Kết thúc = status ENDED.',
  })
  @ApiParam({ name: 'id' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'campaign_exists' })
  async update(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() dto: CampaignFieldsDto,
  ): Promise<void> {
    await this.campaigns.update(actor, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Xóa chiến dịch tạo nhầm',
    description:
      'CMP-5 + DATA-8: chiến dịch đã có lead hoặc người tham dự thì chỉ kết thúc được.',
  })
  @ApiParam({ name: 'id' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'campaign_in_use' })
  async remove(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
  ): Promise<void> {
    await this.campaigns.remove(actor, id);
  }
}
