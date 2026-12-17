import { Body, Controller, Param, Post } from '@nestjs/common';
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
import { AddCareDto } from './care-log.dto.js';
import { CareLogService } from './care-log.service.js';

/** Decided 17/12/2026 (owner): "Quá trình chăm sóc" of a lead. */
@ApiTags('Leads')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('leads')
export class CareLogController {
  constructor(private readonly care: CareLogService) {}

  @Post(':id/care')
  @ApiOperation({
    summary: 'Ghi nhận chăm sóc: lịch sử, liên hệ gần nhất, hẹn liên hệ lại và việc cần làm',
    description:
      'Lỗi: `lead_not_yours` (không giữ và không hỗ trợ lead), `care_next_required`, `care_too_old`, `invalid_input`.',
  })
  add(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: AddCareDto,
  ) {
    return this.care.add(actor, id, dto);
  }
}
