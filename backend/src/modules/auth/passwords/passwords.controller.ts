import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import {
  CurrentActor,
  Public,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import type { Env } from '../../../config/env.validation.js';
import { setSessionCookie } from '../shared/session-cookie.util.js';
import { SessionsService } from '../sign-in/sessions.service.js';
import {
  ChangePasswordDto,
  PasswordResetInfoDto,
  ResetPasswordDto,
} from './passwords.dto.js';
import { PasswordsService } from './passwords.service.js';

@ApiTags('Auth')
@Controller('auth')
export class PasswordsController {
  constructor(
    private readonly passwords: PasswordsService,
    private readonly sessions: SessionsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('password/change')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth(SESSION_COOKIE)
  @ApiOperation({
    summary: 'Đổi mật khẩu của mình',
    description:
      'Đăng xuất mọi thiết bị khác và cấp session mới cho thiết bị hiện tại.',
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({
    description:
      'invalid_current_password, password_unchanged, password_too_weak, invalid_input',
  })
  async changePassword(
    @CurrentActor() actor: Actor,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const token = await this.passwords.changePassword(actor, dto);
    setSessionCookie(res, token, this.sessions.sessionTtlMs, this.config);
  }

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Get('password/reset/:token')
  @ApiOperation({ summary: 'Xem link đặt lại mật khẩu', description: 'Public' })
  @ApiOkResponse({ type: PasswordResetInfoDto })
  @ApiNotFoundResponse({ description: 'invite_invalid' })
  getPasswordReset(
    @Param('token') token: string,
  ): Promise<PasswordResetInfoDto> {
    return this.passwords.getPasswordReset(token);
  }

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Đặt mật khẩu mới bằng link',
    description: 'Public. Link dùng một lần. Đăng xuất khỏi mọi thiết bị.',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'invite_invalid' })
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<void> {
    await this.passwords.resetPassword(dto);
  }
}
