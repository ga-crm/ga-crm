import { Controller, Get, Header, Post, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  Public,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { CalendarQueryDto } from './calendar.dto.js';
import { CalendarService } from './calendar.service.js';

/** Section 17.14: the calendar and its private ICS feed (TASK-6). */
@ApiTags('Tasks')
@ApiCookieAuth(SESSION_COOKIE)
@Controller()
export class CalendarController {
  constructor(private readonly calendars: CalendarService) {}

  @Get('calendar')
  @ApiOperation({
    summary: 'Lịch: việc và cuộc hẹn trong khoảng ngày',
    description: 'TASK-6. Tối đa 62 ngày.',
  })
  calendar(@CurrentActor() actor: Actor, @Query() query: CalendarQueryDto) {
    return this.calendars.calendar(actor, query);
  }

  @Post('calendar/token')
  @ApiOperation({
    summary: 'Tạo link lịch ICS riêng (link cũ hết hiệu lực)',
    description: 'TASK-6. Link chỉ hiện một lần.',
  })
  @ApiCreatedResponse({ description: '{ url }' })
  calendarToken(@CurrentActor() actor: Actor) {
    return this.calendars.newCalendarToken(actor);
  }

  @Public()
  @Get('calendar.ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: 'Feed ICS chỉ đọc',
    description: 'TASK-6. Xác thực bằng token trong link; không dùng cookie.',
  })
  ics(@Query('token') token?: string) {
    return this.calendars.ics(token);
  }
}
