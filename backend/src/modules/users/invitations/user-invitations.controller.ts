import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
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
import { toUserDto } from '../directory/user.view.js';
import {
  InvitedUserDto,
  InviteUrlDto,
  InviteUserDto,
} from './user-invitations.dto.js';
import { UserInvitationsService } from './user-invitations.service.js';

const scopeOf = (actor: Actor): Scope => ({ tenantId: actor.tenantId! });

@ApiTags('Users')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@RequirePermissions(Permission.UsersManage)
@Controller('users')
export class UserInvitationsController {
  constructor(private readonly invitations: UserInvitationsService) {}

  @Post('invite')
  @ApiOperation({
    summary: 'Mời người dùng',
    description: 'Quyền: `users.manage`. Chỉ Chủ GA mới được mời Chủ GA.',
  })
  @ApiCreatedResponse({ type: InvitedUserDto })
  @ApiConflictResponse({ description: 'email_taken, agent_code_taken' })
  @ApiBadRequestResponse({
    description: 'manager_not_found, manager_rank_too_low',
  })
  async invite(
    @CurrentActor() actor: Actor,
    @Body() dto: InviteUserDto,
  ): Promise<InvitedUserDto> {
    const { user, inviteUrl, addedToTree } = await this.invitations.invite(
      scopeOf(actor),
      actor,
      dto,
    );
    return { user: toUserDto(user), inviteUrl, addedToTree };
  }

  @Post(':id/invite')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Gửi lại lời mời (tạo link mới)',
    description: 'Quyền: `users.manage`',
  })
  @ApiOkResponse({ type: InviteUrlDto })
  @ApiConflictResponse({ description: 'not_invited' })
  async resendInvite(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
  ): Promise<InviteUrlDto> {
    return {
      inviteUrl: await this.invitations.resendInvite(scopeOf(actor), actor, id),
    };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Thu hồi lời mời',
    description:
      'Quyền: `users.manage`. Cách xóa duy nhất: chỉ với người dùng chờ kích hoạt chưa từng đăng nhập và chưa có dữ liệu (USER-14).',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'not_invited, user_has_history' })
  async revokeInvite(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
  ): Promise<void> {
    await this.invitations.revokeInvite(scopeOf(actor), actor, id);
  }
}
