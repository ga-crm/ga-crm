import { Body, Controller, Param, Patch } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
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
import { UpdatedUserDto, UpdateUserDto } from './user-profile.dto.js';
import { UserProfileService } from './user-profile.service.js';

const scopeOf = (actor: Actor): Scope => ({ tenantId: actor.tenantId! });

@ApiTags('Users')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@RequirePermissions(Permission.UsersManage)
@Controller('users')
export class UserProfileController {
  constructor(private readonly profile: UserProfileService) {}

  @Patch(':id')
  @ApiOperation({
    summary: 'Sửa họ tên, email, vai trò, mã đại lý',
    description:
      'Quyền: `users.manage`. Đổi email không làm mất mật khẩu (USER-6). Khóa, lưu trữ, kích hoạt lại dùng các route riêng.',
  })
  @ApiOkResponse({ type: UpdatedUserDto })
  @ApiConflictResponse({
    description: 'email_taken, agent_code_taken, last_ga_head',
  })
  @ApiBadRequestResponse({
    description: 'manager_not_found, manager_rank_too_low',
  })
  async update(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<UpdatedUserDto> {
    const { user, addedToTree } = await this.profile.update(
      scopeOf(actor),
      actor,
      id,
      dto,
    );
    return { ...toUserDto(user), addedToTree };
  }
}
