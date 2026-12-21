import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { LeadSupportersService } from '../supporters/lead-supporters.service.js';
import { CreateLeadDto } from './lead-create.dto.js';
import { UpdateLeadDto } from './lead.dto.js';
import { LeadCreateService } from './lead-create.service.js';
import { LeadDetailService } from './lead-detail.service.js';
import { LeadUpdateService } from './lead-update.service.js';

/**
 * Section 17.7: one lead, created, opened and changed. What each person sees and may do is decided
 * by the service (LEAD-6, LEAD-7). `leads/:id` is registered after the controllers whose static
 * paths (`leads/board`, `leads/deleted`...) it would otherwise catch.
 */
@ApiTags('Leads')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('leads')
export class LeadsController {
  constructor(
    private readonly creation: LeadCreateService,
    private readonly details: LeadDetailService,
    private readonly updates: LeadUpdateService,
    private readonly supporters: LeadSupportersService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Thêm lead (LEAD-3)',
    description:
      'Đại lý tạo lead tự khai thác; `leads.manage` tạo lead của GA. Lỗi: `invalid_phone`, `phone_exists`, `agent_not_found`, `campaign_not_found`.',
  })
  create(@CurrentActor() actor: Actor, @Body() dto: CreateLeadDto) {
    return this.creation.create(actor, dto);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Chi tiết lead',
    description: 'Đánh dấu đã xem nếu người mở là đại lý được giao (LEAD-25).',
  })
  async detail(@CurrentActor() actor: Actor, @Param('id', IdPipe) id: string) {
    return {
      ...(await this.details.detail(actor, id)),
      // Decided 26/11/2026: who supports the lead, and whether the viewer may change that
      ...(await this.supporters.forLead(actor, id)),
    };
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Cập nhật lead',
    description:
      'Lỗi: `lead_not_yours`, `interest_locked`, `won_needs_numbers`, `application_required`, `invalid_phone`, `phone_exists`, `campaign_not_found`.',
  })
  update(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: UpdateLeadDto,
  ) {
    return this.updates.update(actor, id, dto);
  }
}
