import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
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
  EditMessageDto,
  MarkReadDto,
  MessagesQueryDto,
  SearchQueryDto,
  SendMessageDto,
} from './messages.dto.js';
import { MessagesService } from './messages.service.js';

/** Realtime slice C2: messages of a conversation, and search across them. */
@ApiTags('Chat')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('chat')
export class ChatMessagesController {
  constructor(private readonly chatMessages: MessagesService) {}

  @Get('search')
  @ApiOperation({
    summary:
      'Tìm trong tin nhắn của tôi (không phân biệt dấu), 30 tin mới nhất',
  })
  search(@CurrentActor() actor: Actor, @Query() query: SearchQueryDto) {
    return this.chatMessages.search(actor, query.q);
  }

  @Get('conversations/:id/messages')
  @ApiOperation({
    summary: 'Tin nhắn, cũ trước; `before` để cuộn lên, `after` để lấy bù',
  })
  messages(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Query() query: MessagesQueryDto,
  ) {
    return this.chatMessages.messages(actor, id, query);
  }

  @Post('conversations/:id/messages')
  @ApiOperation({ summary: 'Gửi tin' })
  send(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.chatMessages.send(actor, id, dto);
  }

  @Patch('conversations/:id/messages/:seq')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sửa tin của mình trong 15 phút' })
  edit(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('seq', ParseIntPipe) seq: number,
    @Body() dto: EditMessageDto,
  ) {
    return this.chatMessages.edit(actor, id, seq, dto.body);
  }

  @Delete('conversations/:id/messages/:seq')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Thu hồi tin của mình (xóa nội dung)' })
  recall(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('seq', ParseIntPipe) seq: number,
  ) {
    return this.chatMessages.recall(actor, id, seq);
  }

  @Post('conversations/:id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Đánh dấu đã đọc tới tin số `seq`' })
  read(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: MarkReadDto,
  ) {
    return this.chatMessages.markRead(actor, id, dto.seq);
  }
}
