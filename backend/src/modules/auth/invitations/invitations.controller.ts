import { Body, Controller, Get, Param, Post, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../../../common/auth.decorators.js';
import type { Env } from '../../../config/env.validation.js';
import { MeDto } from '../me/me.dto.js';
import { MeService } from '../me/me.service.js';
import { setSessionCookie } from '../shared/session-cookie.util.js';
import { SessionsService } from '../sign-in/sessions.service.js';
import { AcceptInviteDto, InviteInfoDto } from './invitations.dto.js';
import { InvitationsService } from './invitations.service.js';

@ApiTags('Auth')
@Public()
@Throttle({ default: { ttl: 60_000, limit: 10 } })
@Controller('invites')
export class InvitesController {
  constructor(
    private readonly invitations: InvitationsService,
    private readonly sessions: SessionsService,
    private readonly me: MeService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get(':token')
  @ApiOperation({ summary: 'Xem thông tin lời mời', description: 'Public' })
  @ApiOkResponse({ type: InviteInfoDto })
  @ApiNotFoundResponse({ description: 'invite_invalid' })
  getInvite(@Param('token') token: string): Promise<InviteInfoDto> {
    return this.invitations.getInvite(token);
  }

  @Post('accept')
  @ApiOperation({
    summary: 'Kích hoạt tài khoản',
    description:
      'Public. Đặt mật khẩu và tự động đăng nhập. Link chỉ dùng được một lần.',
  })
  @ApiCreatedResponse({ type: MeDto })
  @ApiNotFoundResponse({ description: 'invite_invalid' })
  async accept(
    @Body() dto: AcceptInviteDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeDto> {
    const { actor, token } = await this.invitations.acceptInvite(dto);
    setSessionCookie(res, token, this.sessions.sessionTtlMs, this.config);
    return this.me.get(actor);
  }
}
