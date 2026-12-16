import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  RequireRoles,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { Role } from '../../../common/rbac.js';
import { MonitoringDto, MonitoringQueryDto } from './monitoring.dto.js';
import { MonitoringService } from './monitoring.service.js';

/** Decided 17/12/2026 (owner): how the servers are doing, for the Platform Admin only. */
@ApiTags('Platform')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden: chỉ Quản trị nền tảng' })
@RequireRoles(Role.PlatformAdmin)
@Controller('platform/monitoring')
export class MonitoringController {
  constructor(private readonly monitoring: MonitoringService) {}

  @Get()
  @ApiOperation({
    summary: 'Giám sát hệ thống',
    description:
      'Máy chủ, PostgreSQL, Valkey, API và worker trong 1 giờ, 24 giờ hoặc 7 ngày qua, đọc từ VictoriaMetrics. Không có dữ liệu của GA hay khách hàng.',
  })
  @ApiOkResponse({ type: MonitoringDto })
  overview(@Query() query: MonitoringQueryDto): Promise<MonitoringDto> {
    return this.monitoring.overview(query.range);
  }
}
