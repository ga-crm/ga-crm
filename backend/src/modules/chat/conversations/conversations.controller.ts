import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import {
  ChatPrefsDto,
  CreateGroupDto,
  OpenDirectDto,
  PeopleQueryDto,
  RenameGroupDto,
} from './conversations.dto.js';
import { ConversationsService } from './conversations.service.js';

/** Realtime slices C2 and C3: conversations inside a GA. New messages reach browsers as `chat.message` events. */
@ApiTags('Chat')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('chat')
export class ChatController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get('people')
  @ApiOperation({ summary: 'Người trong GA để bắt đầu trò chuyện' })
  people(@CurrentActor() actor: Actor, @Query() query: PeopleQueryDto) {
    return this.conversations.people(actor, query.q);
  }

  @Get('conversations')
  @ApiOperation({
    summary: 'Các cuộc trò chuyện của tôi, kèm tin cuối và số chưa đọc',
  })
  list(@CurrentActor() actor: Actor) {
    return this.conversations.list(actor);
  }

  @Get('unread')
  @ApiOperation({
    summary: 'Tổng tin chưa đọc (bỏ cuộc trò chuyện đã tắt thông báo)',
  })
  unread(@CurrentActor() actor: Actor) {
    return this.conversations.unreadTotal(actor);
  }

  @Post('direct')
  @ApiOperation({ summary: 'Mở chat 1:1 (tạo nếu chưa có)' })
  openDirect(@CurrentActor() actor: Actor, @Body() dto: OpenDirectDto) {
    return this.conversations.openDirect(actor, dto.userId);
  }

  @Post('groups')
  @ApiOperation({ summary: 'Tạo nhóm; người tạo là chủ nhóm' })
  createGroup(@CurrentActor() actor: Actor, @Body() dto: CreateGroupDto) {
    return this.conversations.createGroup(actor, dto);
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: 'Một cuộc trò chuyện và thành viên' })
  get(@CurrentActor() actor: Actor, @Param('id', IdPipe) id: string) {
    return this.conversations.get(actor, id);
  }

  @Patch('conversations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Đổi tên nhóm (chủ nhóm, phó nhóm)' })
  rename(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: RenameGroupDto,
  ) {
    return this.conversations.rename(actor, id, dto.title);
  }

  @Put('conversations/:id/prefs')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Tắt thông báo, ghim (chỉ cho tôi)' })
  prefs(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: ChatPrefsDto,
  ) {
    return this.conversations.setPrefs(actor, id, dto);
  }

  @Delete('conversations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Xóa cuộc trò chuyện ở phía tôi (người khác vẫn còn tin nhắn)',
  })
  clear(@CurrentActor() actor: Actor, @Param('id', IdPipe) id: string) {
    return this.conversations.clear(actor, id);
  }
}
