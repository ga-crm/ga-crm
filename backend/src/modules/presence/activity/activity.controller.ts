import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { ActivityService } from './activity.service.js';

/** Realtime slice C1: how many people use the CRM each day. */
@ApiTags('Presence')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('presence')
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get('activity')
  @RequirePermissions(Permission.UsersManage)
  @ApiOperation({
    summary: 'Người dùng hoạt động (DAU, WAU, MAU)',
    description:
      'Số người dùng hoạt động hôm nay, 7 ngày, 30 ngày, và theo từng ngày trong 30 ngày (ngày Việt Nam).',
  })
  activeUsers(@CurrentActor() actor: Actor) {
    return this.activity.summary(actor);
  }
}
