import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { ReportRangeDto } from '../shared/report.dto.js';
import { CareService } from './care.service.js';

/** Section 17.13: R7 in the agent-tree layout (RPT-1). Who sees what: RPT-3. */
@ApiTags('Reports')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('reports')
export class CareController {
  constructor(private readonly careReport: CareService) {}

  @Get('care')
  @ApiOperation({
    summary: 'R7 Khối lượng chăm sóc',
    description:
      'Khách có tín hiệu theo đại lý sở hữu (hiện tại) và liên hệ / ghi chú trên khách trong kỳ.',
  })
  care(@CurrentActor() actor: Actor, @Query() query: ReportRangeDto) {
    return this.careReport.care(actor, query);
  }
}
