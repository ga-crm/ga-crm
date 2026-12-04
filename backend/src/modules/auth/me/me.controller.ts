import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  AllowMfaSetup,
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { MeDto, UpdateMeDto } from './me.dto.js';
import { MeService } from './me.service.js';

@ApiTags('Auth')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('me')
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get()
  @AllowMfaSetup()
  @ApiOperation({
    summary: 'Người dùng hiện tại, GA, vai trò, quyền, phạm vi dữ liệu',
    description:
      '`mfa.setupRequired`: phải cài MFA trước khi dùng các API khác (USER-16).',
  })
  @ApiOkResponse({ type: MeDto })
  @ApiUnauthorizedResponse({ description: 'unauthenticated' })
  get(@CurrentActor() actor: Actor): Promise<MeDto> {
    return this.me.get(actor);
  }

  @Patch()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cập nhật họ tên và giao diện của mình' })
  @ApiNoContentResponse()
  async update(
    @CurrentActor() actor: Actor,
    @Body() dto: UpdateMeDto,
  ): Promise<void> {
    await this.me.update(actor, dto);
  }
}
