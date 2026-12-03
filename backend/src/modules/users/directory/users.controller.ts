import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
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
import {
  ListUsersQueryDto,
  UserDto,
  UsersPageDto,
} from './user-directory.dto.js';
import { UserDirectoryService } from './user-directory.service.js';
import { toUserDto } from './user.view.js';

const scopeOf = (actor: Actor): Scope => ({ tenantId: actor.tenantId! });

@ApiTags('Users')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@RequirePermissions(Permission.UsersManage)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UserDirectoryService) {}

  @Get()
  @ApiOperation({
    summary: 'Danh sách người dùng của GA',
    description: 'Quyền: `users.manage`',
  })
  @ApiOkResponse({ type: UsersPageDto })
  async list(
    @CurrentActor() actor: Actor,
    @Query() query: ListUsersQueryDto,
  ): Promise<UsersPageDto> {
    const { items, total } = await this.users.list(scopeOf(actor), query);
    const agentNames = await this.users.agentNames(
      scopeOf(actor),
      items.flatMap((user) => user.agentCode ?? []),
    );
    return {
      items: items.map((user) => ({
        ...toUserDto(user),
        ...(user.agentCode && {
          agentName: agentNames.get(user.agentCode) ?? null,
        }),
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Chi tiết người dùng',
    description: 'Quyền: `users.manage`',
  })
  @ApiOkResponse({ type: UserDto })
  @ApiNotFoundResponse({ description: 'not_found (kể cả khi thuộc GA khác)' })
  async get(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
  ): Promise<UserDto> {
    return toUserDto(await this.users.getById(scopeOf(actor), id));
  }
}
