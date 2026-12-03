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
import { InviteUrlDto } from '../invitations/user-invitations.dto.js';
import { ArchiveUserDto } from './user-lifecycle.dto.js';
import { UserLifecycleService } from './user-lifecycle.service.js';

const scopeOf = (actor: Actor): Scope => ({ tenantId: actor.tenantId! });

@ApiTags('Users')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@RequirePermissions(Permission.UsersManage)
@Controller('users')
export class UserLifecycleController {
  constructor(private readonly lifecycle: UserLifecycleService) {}

  @Post(':id/disable')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Khóa người dùng',
    description:
      'Quyền: `users.manage`. Xóa mọi phiên và mật khẩu ngay (USER-10); dữ liệu và lịch sử giữ nguyên. Chỉ Chủ GA khóa được Chủ GA.',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({
    description: 'invite_pending, cannot_disable_self, last_ga_head',
  })
  async disable(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
  ): Promise<void> {
    await this.lifecycle.disable(scopeOf(actor), actor, id);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Lưu trữ người dùng đã nghỉ',
    description:
      'Quyền: `users.manage`. Như khóa, và giải phóng mã đại lý cho người dùng mới (USER-13). Người đã lưu trữ ẩn khỏi danh sách mặc định.',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({
    description: 'invite_pending, cannot_disable_self, last_ga_head',
  })
  async archive(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: ArchiveUserDto,
  ): Promise<void> {
    await this.lifecycle.archive(scopeOf(actor), actor, id, dto.reason);
  }

  @Post(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Kích hoạt lại người dùng đã khóa hoặc lưu trữ',
    description:
      'Quyền: `users.manage`. Người dùng về trạng thái chờ kích hoạt kèm lời mời mới, vì mật khẩu cũ đã bị xóa (USER-11).',
  })
  @ApiOkResponse({ type: InviteUrlDto })
  @ApiConflictResponse({
    description: 'agent_code_taken, not_invited, invite_pending',
  })
  async reactivate(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
  ): Promise<InviteUrlDto> {
    return {
      inviteUrl: await this.lifecycle.reactivate(scopeOf(actor), actor, id),
    };
  }
}
