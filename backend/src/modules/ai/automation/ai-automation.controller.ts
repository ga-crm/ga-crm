import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Put,
} from '@nestjs/common';
import {
  ApiCookieAuth,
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
import { AiAutomationsDto } from './ai-automation.dto.js';
import { AiAutomationService } from './ai-automation.service.js';

/** Slice 7f: the work the assistant does on its own for a person; off by default. */
@ApiTags('AI')
@ApiCookieAuth(SESSION_COOKIE)
@RequirePermissions(Permission.AiUse)
@Controller('ai')
export class AiAutomationController {
  constructor(private readonly automation: AiAutomationService) {}

  @Get('automations')
  @ApiOperation({
    summary: 'Việc AI tự làm cho mình',
    description:
      'Lát 7f: bản tin sáng, chào lead mới, lời chúc khách, tổng kết tuần; mặc định tắt.',
  })
  automations(@CurrentActor() actor: Actor) {
    return this.automation.get(actor);
  }

  @Put('automations')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Bật / tắt việc AI tự làm',
    description:
      '`ai_agent_unavailable` với Quản trị viên (trợ lý không đọc dữ liệu CRM). Có audit.',
  })
  @ApiNoContentResponse()
  async setAutomations(
    @CurrentActor() actor: Actor,
    @Body() dto: AiAutomationsDto,
  ): Promise<void> {
    await this.automation.set(actor, dto);
  }
}
