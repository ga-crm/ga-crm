import { Controller, Get, Param, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentActor, RequireRoles, SESSION_COOKIE } from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { reserveUpload } from '../../leads/leads.api.js';
import { ListFeedbackQueryDto } from './feedback.dto.js';
import { FeedbackService } from './feedback.service.js';
import { readFeedback } from './feedback-upload.util.js';

/** Decided 17/12/2026 (owner): feedback on the platform, sent by anyone in a GA, read by its director. */
@ApiTags('Feedback')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('feedback')
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['kind', 'body'],
      properties: {
        kind: { type: 'string', enum: ['BUG', 'IDEA', 'HARD_TO_USE', 'OTHER'] },
        body: { type: 'string', maxLength: 2000 },
        page: { type: 'string', maxLength: 200 },
        files: { type: 'array', maxItems: 3, items: { type: 'string', format: 'binary' } },
      },
    },
  })
  @ApiOperation({
    summary: 'Gửi góp ý cải thiện nền tảng cho Chủ GA (kèm tối đa 3 ảnh, mỗi ảnh tối đa 5 MB)',
    description:
      'Mọi vai trò trong GA. Tên người gửi luôn hiện với Chủ GA. Tối đa 10 góp ý mỗi người trong 24 giờ. ' +
      'Lỗi: `invalid_input`, `image_type`, `image_too_large`, `image_unreadable`, `feedback_rate_limited` (kèm Retry-After), `storage_disk_full`, `upload_busy`.',
  })
  async send(@CurrentActor() actor: Actor, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // A place in this process first: a crowd is turned away before its bytes fill the memory
    const release = reserveUpload();
    try {
      return await this.feedback.send(actor, await readFeedback(req, res));
    } finally {
      release();
    }
  }

  @Get()
  @RequireRoles(Role.GAD)
  @ApiOperation({ summary: 'Góp ý của GA, mới nhất trước (chỉ Chủ GA)' })
  list(@CurrentActor() actor: Actor, @Query() query: ListFeedbackQueryDto) {
    return this.feedback.list(actor, query);
  }

  @Get(':id/images/:imageId')
  @RequireRoles(Role.GAD)
  @ApiOperation({ summary: 'Xem một ảnh của góp ý (`size=small` cho ảnh nhỏ; chỉ Chủ GA)' })
  async image(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('imageId', IdPipe) imageId: string,
    @Query('size') size: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { body } = await this.feedback.image(actor, id, imageId, size === 'small');
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Never run as a page; an image never changes, so the browser keeps it for the session
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
    return new StreamableFile(body);
  }
}
