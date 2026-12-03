import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Put,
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
import { NotificationPrefsDto } from './notification-prefs.dto.js';
import { NotificationPrefsService } from './notification-prefs.service.js';

/** NTF-3: what the signed-in person chooses to receive. */
@ApiTags('Notifications')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('notifications')
export class NotificationPrefsController {
  constructor(private readonly preferences: NotificationPrefsService) {}

  @Get('prefs')
  @ApiOperation({
    summary: 'Tùy chọn nhận thông báo theo từng sự kiện (NTF-3)',
  })
  prefs(@CurrentActor() actor: Actor) {
    return this.preferences.prefs(actor);
  }

  @Put('prefs')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Bật / tắt thông báo theo sự kiện (NTF-3)' })
  @ApiNoContentResponse()
  async setPrefs(
    @CurrentActor() actor: Actor,
    @Body() dto: NotificationPrefsDto,
  ): Promise<void> {
    await this.preferences.setPrefs(actor, dto.items);
  }
}
