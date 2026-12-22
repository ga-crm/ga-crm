import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  CurrentActor,
  Public,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import {
  ExchangeHubCodeDto,
  HubPersonDto,
  HubSignInUrlDto,
  StartHubSignInDto,
} from './hub-sign-in.dto.js';
import { HubSignInService } from './hub-sign-in.service.js';

/** Signing in to the marketing hub with a CRM account (docs/ket-noi-hub.md). */
@ApiTags('Hub')
@Controller('auth/hub')
export class HubSignInController {
  constructor(private readonly hub: HubSignInService) {}

  @Post('codes')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(SESSION_COOKIE)
  @ApiOperation({
    summary: 'Sang Hub bằng tài khoản CRM đang đăng nhập',
    description: 'Trả địa chỉ của Hub kèm mã dùng một lần, sống 60 giây.',
  })
  @ApiOkResponse({ type: HubSignInUrlDto })
  @ApiServiceUnavailableResponse({ description: 'hub_not_ready' })
  start(
    @CurrentActor() actor: Actor,
    @Body() dto: StartHubSignInDto,
  ): Promise<HubSignInUrlDto> {
    return this.hub.start(actor, dto);
  }

  // No session: the caller is the hub's server, known by its secret
  @Public()
  // Everybody's sign-ins come from the hub's one address
  @Throttle({ default: { ttl: 60_000, limit: 600 } })
  @Post('token')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Máy chủ Hub đổi mã lấy thông tin người đăng nhập',
    description:
      'Header `Authorization: Bearer <HUB_CLIENT_SECRET>`. Mỗi mã chỉ đổi được một lần.',
  })
  @ApiOkResponse({ type: HubPersonDto })
  @ApiUnauthorizedResponse({ description: 'unauthenticated' })
  @ApiBadRequestResponse({ description: 'hub_code_invalid' })
  exchange(
    @Headers('authorization') authorization: string | undefined,
    @Body() dto: ExchangeHubCodeDto,
  ): Promise<HubPersonDto> {
    return this.hub.exchange(authorization, dto);
  }
}
