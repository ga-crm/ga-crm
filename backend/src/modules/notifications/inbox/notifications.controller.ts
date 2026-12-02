import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { ListNotificationsQueryDto, MarkReadDto } from './inbox.dto.js';
import { NotificationInboxService } from './inbox.service.js';

/** Section 17.12: the in-app notifications of the signed-in person (NTF-1); preferences are in preferences/. */
@ApiTags('Notifications')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly inbox: NotificationInboxService) {}

  @Get()
  @ApiOperation({
    summary: 'Thông báo của tôi, mới nhất trước',
    description: 'Trả thêm `unread` (số chưa đọc).',
  })
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListNotificationsQueryDto,
  ) {
    return this.inbox.list(actor, query);
  }

  @Get('unread')
  @ApiOperation({ summary: 'Số thông báo chưa đọc (cho chuông)' })
  unread(@CurrentActor() actor: Actor) {
    return this.inbox.unreadCount(actor);
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Đánh dấu đã đọc: `{ids}` hoặc `{all: true}`' })
  @ApiNoContentResponse()
  async read(
    @CurrentActor() actor: Actor,
    @Body() dto: MarkReadDto,
  ): Promise<void> {
    await this.inbox.markRead(actor, dto);
  }
}
