import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { ReportRangeDto } from '../shared/report.dto.js';
import { ConversionService } from './conversion.service.js';
import { HandoversService } from './handovers.service.js';

/** Section 17.13: R1 and R8 in the agent-tree layout (RPT-1). Who sees what: RPT-3. */
@ApiTags('Reports')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('reports')
export class ConversionController {
  constructor(
    private readonly conversionReport: ConversionService,
    private readonly handoversReport: HandoversService,
  ) {}

  @Get('conversion')
  @ApiOperation({
    summary: 'R1 Báo cáo chuyển đổi',
    description:
      'Theo đại lý, lead có ngày lead trong kỳ. Một cột cho mỗi Nhu cầu của Danh mục.',
  })
  conversion(@CurrentActor() actor: Actor, @Query() query: ReportRangeDto) {
    return this.conversionReport.conversion(actor, query);
  }

  @Get('handovers')
  @ApiOperation({
    summary: 'R8 Lần bàn giao lead',
    description:
      'Nhận, bàn giao đi, bàn giao không liên hệ, số ngày giữ (LEAD-28).',
  })
  handovers(@CurrentActor() actor: Actor, @Query() query: ReportRangeDto) {
    return this.handoversReport.handovers(actor, query);
  }
}
