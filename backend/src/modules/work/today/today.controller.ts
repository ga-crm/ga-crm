import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { TodayService } from './today.service.js';

/** Section 17.14: the "Hôm nay" board (TASK-5). */
@ApiTags('Tasks')
@ApiCookieAuth(SESSION_COOKIE)
@Controller()
export class TodayController {
  constructor(private readonly board: TodayService) {}

  @Get('today')
  @ApiOperation({ summary: 'Hôm nay', description: 'TASK-5 + mục 16.2.' })
  today(@CurrentActor() actor: Actor) {
    return this.board.today(actor);
  }
}
