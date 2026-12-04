import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { DashboardQueryDto } from './dashboard.dto.js';
import { DashboardService } from './dashboard.service.js';

/** Section 17.13: the home page's figures. Who sees what: RPT-3. */
@ApiTags('Reports')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('reports')
export class DashboardController {
  constructor(private readonly dashboardReport: DashboardService) {}

  @Get('dashboard')
  @ApiOperation({
    summary: 'Số liệu trang chủ',
    description:
      'Lead trong phạm vi báo cáo của người dùng (RPT-3): pipeline theo giai đoạn, lead mới và đã liên hệ theo ngày, theo nguồn, theo đại lý. Không có phạm vi thì `available: false`. Thay đổi đến qua sự kiện WebSocket `dashboard.changed`.',
  })
  dashboard(@CurrentActor() actor: Actor, @Query() query: DashboardQueryDto) {
    return this.dashboardReport.dashboard(actor, query.days ?? 30);
  }
}
