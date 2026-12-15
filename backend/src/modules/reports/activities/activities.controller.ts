import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { ReportRangeDto } from '../shared/report.dto.js';
import { ActivityDetailsQueryDto } from './activities.dto.js';
import { ActivitiesService } from './activities.service.js';
import { ActivityDetailsService } from './activity-details.service.js';

/** Section 17.13: R2 and the activities behind its numbers. Who sees what: RPT-3. */
@ApiTags('Reports')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('reports')
export class ActivitiesController {
  constructor(
    private readonly activitiesReport: ActivitiesService,
    private readonly details: ActivityDetailsService,
  ) {}

  @Get('activities')
  @ApiOperation({
    summary: 'R2 Hoạt động đại lý',
    description:
      'Liên hệ CRM và 07_Activities theo ngày Việt Nam, gộp trùng cùng số trong ngày. Mỗi dòng còn có số hoạt động theo ngày (`day:YYYY-MM-DD`) và số góp ý theo ngày (`commentDay:YYYY-MM-DD`), chỉ những ngày khác 0, cho heatmap (15/12/2026).',
  })
  activities(@CurrentActor() actor: Actor, @Query() query: ReportRangeDto) {
    return this.activitiesReport.activities(actor, query);
  }

  @Get('activities/details')
  @ApiOperation({
    summary: 'R2: các hoạt động đằng sau một con số',
    description:
      'Theo đại lý (một dòng hoặc cả đội), loại hoặc nguồn, trong kỳ; mỗi dòng có tính vào báo cáo hay không và lý do (trùng cùng số trong ngày, hoặc Success nháp / từ chối). Tối đa 500 dòng, mới nhất trước.',
  })
  activityDetails(
    @CurrentActor() actor: Actor,
    @Query() query: ActivityDetailsQueryDto,
  ) {
    return this.details.activityDetails(actor, query);
  }
}
