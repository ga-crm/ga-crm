import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { FunnelQueryDto } from './funnel.dto.js';
import { FunnelService } from './funnel.service.js';

/** Section 17.13: R3. Who sees what: RPT-3. */
@ApiTags('Reports')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('reports')
export class FunnelController {
  constructor(private readonly funnelReport: FunnelService) {}

  @Get('funnel')
  @ApiOperation({
    summary: 'R3 Phễu theo nguồn và chiến dịch',
    description:
      'Lead trong kỳ theo nguồn / chiến dịch / nguồn SĐT: đã liên hệ, cơ hội, đã chốt, đã liên kết, phát hành, APE, chi phí.',
  })
  funnel(@CurrentActor() actor: Actor, @Query() query: FunnelQueryDto) {
    return this.funnelReport.funnel(actor, query);
  }
}
