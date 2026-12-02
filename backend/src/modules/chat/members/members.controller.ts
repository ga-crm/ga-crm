import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { AddMembersDto, SetRoleDto } from './members.dto.js';
import { MembersService } from './members.service.js';

/** Realtime slice C3: members of a group and their roles. */
@ApiTags('Chat')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('chat')
export class ChatMembersController {
  constructor(private readonly members: MembersService) {}

  @Post('conversations/:id/members')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Thêm thành viên (chủ nhóm, phó nhóm)' })
  addMembers(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: AddMembersDto,
  ) {
    return this.members.addMembers(actor, id, dto.userIds);
  }

  @Delete('conversations/:id/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Xóa thành viên, hoặc rời nhóm khi là chính mình' })
  removeMember(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('userId', IdPipe) userId: string,
  ) {
    return this.members.removeMember(actor, id, userId);
  }

  @Put('conversations/:id/members/:userId/role')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Đặt hoặc bỏ phó nhóm (chủ nhóm)' })
  setRole(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('userId', IdPipe) userId: string,
    @Body() dto: SetRoleDto,
  ) {
    return this.members.setRole(actor, id, userId, dto.role);
  }
}
