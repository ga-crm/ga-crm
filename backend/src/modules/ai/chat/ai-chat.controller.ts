import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentActor,
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { ErrorCode } from '../../../common/errors.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { AiConversationsService } from './ai-conversations.service.js';
import { AiPreferencesService } from './ai-preferences.service.js';
import { AiTurnService } from './ai-turn.service.js';
import {
  AiFeedbackDto,
  AiPreferencesDto,
  CreateAiConversationDto,
  ListAiConversationsQueryDto,
  SendAiMessageDto,
} from './ai-chat.dto.js';

/** Section 17.13: the assistant drawer (AI-3, AI-8), ai.use; each user reaches only their own. */
@ApiTags('AI')
@ApiCookieAuth(SESSION_COOKIE)
@RequirePermissions(Permission.AiUse)
@Controller('ai')
export class AiChatController {
  private readonly logger = new Logger(AiChatController.name);

  constructor(
    private readonly conversations: AiConversationsService,
    private readonly preferenceStore: AiPreferencesService,
    private readonly turns: AiTurnService,
  ) {}

  @Get('agents')
  @ApiOperation({
    summary: 'Các trợ lý dùng được',
    description: 'Kèm `enabled`: AI của GA đang bật hay tắt.',
  })
  agents(@CurrentActor() actor: Actor) {
    return this.conversations.agents(actor);
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Cài đặt trợ lý của chính mình' })
  preferences(@CurrentActor() actor: Actor) {
    return this.preferenceStore.get(actor);
  }

  @Put('preferences')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Đổi cài đặt trợ lý của chính mình',
    description:
      'Bật / tắt gợi ý câu hỏi tiếp theo (quyết định 30/11/2026). Có audit.',
  })
  @ApiNoContentResponse()
  async setPreferences(
    @CurrentActor() actor: Actor,
    @Body() dto: AiPreferencesDto,
  ): Promise<void> {
    await this.preferenceStore.set(actor, dto);
  }

  @Put('conversations/:id/messages/:messageId/feedback')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Đánh giá 👍 / 👎 một câu trả lời',
    description:
      '`value` null là bỏ đánh giá; `reason` chỉ đi cùng DOWN. Có audit.',
  })
  @ApiNoContentResponse()
  async feedback(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Body() dto: AiFeedbackDto,
  ): Promise<void> {
    await this.conversations.feedback(actor, id, messageId, dto);
  }

  @Get('conversations')
  @ApiOperation({ summary: 'Trò chuyện trước (30 mới nhất, của chính mình)' })
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListAiConversationsQueryDto,
  ) {
    return this.conversations.list(actor, query.context, query.ref);
  }

  @Post('conversations')
  @ApiOperation({ summary: 'Cuộc trò chuyện mới', description: 'Có audit.' })
  create(@CurrentActor() actor: Actor, @Body() dto: CreateAiConversationDto) {
    return this.conversations.create(actor, dto);
  }

  @Delete('conversations')
  @ApiOperation({
    summary: 'Xóa toàn bộ lịch sử trò chuyện của mình',
    description: 'Mới (quyết định 30/11/2026). Mức dùng token vẫn giữ (AI-36).',
  })
  removeAll(@CurrentActor() actor: Actor) {
    return this.conversations.removeAll(actor);
  }

  @Get('conversations/:id')
  @ApiOperation({
    summary: 'Một cuộc trò chuyện',
    description:
      '`names` đổi token như [L1] thành tên thật để hiển thị (AI-20).',
  })
  get(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.conversations.get(actor, id);
  }

  @Delete('conversations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Xóa cuộc trò chuyện', description: 'AI-36.' })
  @ApiNoContentResponse()
  async remove(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
  ): Promise<void> {
    await this.conversations.remove(actor, id);
  }

  @Post('conversations/:id/messages')
  @ApiProduces('text/event-stream')
  @ApiOperation({
    summary: 'Gửi câu hỏi, nhận câu trả lời dạng stream',
    description:
      'Sự kiện `meta`, `delta {text}`, `tool {name}`, `done {id, names, usage}`, `suggestions {items}` hoặc `error {error}`. Lỗi trước khi stream (`ai_disabled`, 404) trả JSON như mọi route.',
  })
  async send(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() dto: SendAiMessageDto,
    @Res() res: Response,
  ): Promise<void> {
    // Throws before any byte is written, so the usual JSON error goes out
    const turn = await this.turns.prepare(actor, id, dto.text, dto.task);
    const abort = new AbortController();
    // The user closed the drawer or pressed stop: the provider call is cancelled too
    res.on('close', () => abort.abort());
    res.status(HttpStatus.OK);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    // A reverse proxy must pass each piece through as it comes
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    const write = (event: string, data: unknown) => {
      if (!res.writableEnded && !res.destroyed)
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    try {
      for await (const { event, data } of this.turns.stream(
        actor,
        turn,
        abort.signal,
      ))
        write(event, data);
    } catch (error) {
      this.logger.error(error);
      write('error', { error: ErrorCode.Internal });
    }
    if (!res.writableEnded) res.end();
  }
}
