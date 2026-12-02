import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  AllowMfaPending,
  AllowMfaSetup,
  CurrentActor,
  Public,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import type { Env } from '../../../config/env.validation.js';
import { MeDto } from '../me/me.dto.js';
import { MeService } from '../me/me.service.js';
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
} from '../shared/session-cookie.util.js';
import { SignInDto } from './sign-in.dto.js';
import { SignInService } from './sign-in.service.js';
import { SessionsService } from './sessions.service.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly signInService: SignInService,
    private readonly sessions: SessionsService,
    private readonly me: MeService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Public()
  // Above the spec's 10 because a whole GA office can share one IP; guessing is limited by LoginGuardService
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @Post('sign-in/email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Đăng nhập',
    description:
      'Đặt session cookie. Sau khi gọi thành công, mọi API khác trên Swagger tự dùng cookie này. Tài khoản đã bật MFA nhận `{mfaRequired: true}` và phải gọi `POST /auth/mfa/verify` (USER-16).',
  })
  @ApiOkResponse({ type: MeDto })
  @ApiUnauthorizedResponse({ description: 'invalid_credentials' })
  @ApiTooManyRequestsResponse({
    description:
      'rate_limited: 60 lần/phút theo IP; 50 lần sai/15 phút theo IP; 5 lần sai/phút theo tài khoản; 10 lần sai liên tiếp sẽ khóa tạm 15-60 phút. Có header Retry-After.',
  })
  async signIn(
    @Body() dto: SignInDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeDto | { mfaRequired: true }> {
    const { actor, token, mfaPending } = await this.signInService.signIn(
      dto,
      readSessionToken(req, this.config),
    );
    setSessionCookie(res, token, this.sessions.sessionTtlMs, this.config);
    // USER-16: the session opens with POST /auth/mfa/verify
    if (mfaPending) return { mfaRequired: true };
    return this.me.get(actor);
  }

  @Post('sign-out')
  @AllowMfaPending()
  @AllowMfaSetup()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth(SESSION_COOKIE)
  @ApiOperation({ summary: 'Đăng xuất thiết bị hiện tại' })
  @ApiNoContentResponse()
  async signOut(
    @CurrentActor() actor: Actor,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.signInService.signOut(
      readSessionToken(req, this.config) ?? '',
      actor,
    );
    clearSessionCookie(res, this.config);
  }

  @Post('sign-out-others')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth(SESSION_COOKIE)
  @ApiOperation({ summary: 'Đăng xuất khỏi mọi thiết bị khác' })
  @ApiNoContentResponse()
  async signOutOthers(
    @CurrentActor() actor: Actor,
    @Req() req: Request,
  ): Promise<void> {
    await this.signInService.signOutOthers(
      readSessionToken(req, this.config) ?? '',
      actor,
    );
  }
}
