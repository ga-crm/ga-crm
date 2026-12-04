import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { AdminSetPasswordDto, ResetUrlDto } from './user-passwords.dto.js';
import { UserPasswordsService } from './user-passwords.service.js';

const scopeOf = (actor: Actor): Scope => ({ tenantId: actor.tenantId! });

@ApiTags('Users')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@RequirePermissions(Permission.UsersManage)
@Controller('users')
export class UserPasswordsController {
  constructor(private readonly passwords: UserPasswordsService) {}

  @Post(':id/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Quản trị viên đổi mật khẩu cho người dùng',
    description:
      'Quyền: `users.manage`. Người dùng bị đăng xuất khỏi mọi thiết bị. Chỉ Chủ GA mới thao tác được trên tài khoản Chủ GA.',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({
    description: 'cannot_reset_self, invite_pending, user_disabled',
  })
  async setPassword(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: AdminSetPasswordDto,
  ): Promise<void> {
    await this.passwords.setPassword(scopeOf(actor), actor, id, dto.password);
  }

  @Post(':id/password-reset')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Tạo link đặt lại mật khẩu',
    description:
      'Quyền: `users.manage`. Link dùng một lần, hiệu lực 1 giờ. Mật khẩu cũ vẫn dùng được đến khi link được sử dụng.',
  })
  @ApiOkResponse({ type: ResetUrlDto })
  @ApiConflictResponse({
    description: 'cannot_reset_self, invite_pending, user_disabled',
  })
  async createPasswordReset(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
  ): Promise<ResetUrlDto> {
    return {
      resetUrl: await this.passwords.createPasswordReset(
        scopeOf(actor),
        actor,
        id,
      ),
    };
  }
}
