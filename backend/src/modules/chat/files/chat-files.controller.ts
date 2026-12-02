import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { contentDisposition } from './chat-files.rules.js';
import { ChatFilesService } from './chat-files.service.js';
import { readUpload } from './chat-upload.util.js';

/** Realtime slice C4, K8: images and files sent in chat. */
@ApiTags('Chat')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('chat')
export class ChatFilesController {
  constructor(private readonly files: ChatFilesService) {}

  @Post('conversations/:id/files')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        files: { type: 'array', items: { type: 'string', format: 'binary' } },
      },
    },
  })
  @ApiOperation({
    summary:
      'Tải file lên để gửi kèm tin (ảnh, PDF, Word, Excel, PowerPoint; tối đa 10 MB, 5 file)',
    description:
      'Trả về id của từng file; gửi tin với `fileIds`. File không được gửi trong 1 ngày sẽ bị xóa.',
  })
  async upload(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.files.upload(actor, id, await readUpload(req, res));
  }

  @Get('files/:fileId')
  @ApiOperation({
    summary: 'Xem hoặc tải một file trong chat (`download=1` để tải về)',
  })
  async file(
    @CurrentActor() actor: Actor,
    @Param('fileId', IdPipe) fileId: string,
    @Query('download') download: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { file, body } = await this.files.open(actor, fileId);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Length', String(file.size));
    res.setHeader(
      'Content-Disposition',
      contentDisposition(file.name, file.kind === 'IMAGE' && download !== '1'),
    );
    // Never run as a page, whatever is inside; the browser may keep it for the session
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return new StreamableFile(body);
  }
}
