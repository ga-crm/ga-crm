import { Controller, Get, Param, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentActor, SESSION_COOKIE } from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { UploadLeadImageQueryDto } from './lead-note-images.dto.js';
import { LeadNoteImagesService } from './lead-note-images.service.js';
import { reserveUpload } from './image-processing.util.js';
import { readImage } from './note-image-upload.util.js';

/** Decided 17/12/2026 (owner): images on a lead's notes. */
@ApiTags('Leads')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('leads')
export class LeadNoteImagesController {
  constructor(private readonly images: LeadNoteImagesService) {}

  @Post(':id/images')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiOperation({
    summary: 'Tải một ảnh lên để gắn vào ghi chú hoặc mô tả khách hàng (JPEG, PNG, WebP; tối đa 5 MB)',
    description:
      'Người viết ghi chú của lead; với `for=description` là người sửa được lead. Trả về id; thêm ghi chú hoặc liên hệ với `imageIds`, lưu mô tả với `addImageIds`. Ảnh không gắn vào đâu trong 1 ngày bị xóa. ' +
      'Lỗi: `image_type`, `image_too_large`, `image_unreadable`, `upload_rate_limited` (kèm Retry-After), `lead_image_limit`, `plan_storage_limit`, `storage_disk_full`, `upload_busy` (thử lại sau Retry-After giây), `lead_not_yours`.',
  })
  async upload(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Query() query: UploadLeadImageQueryDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // A place in this process first: a crowd is turned away before its bytes fill the memory
    const release = reserveUpload();
    try {
      return await this.images.upload(actor, id, await readImage(req, res), query.for === 'description');
    } finally {
      release();
    }
  }

  @Get(':id/images/:imageId')
  @ApiOperation({ summary: 'Xem một ảnh của ghi chú hoặc mô tả (`size=small` cho ảnh nhỏ)' })
  async image(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('imageId', IdPipe) imageId: string,
    @Query('size') size: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { body } = await this.images.open(actor, id, imageId, size === 'small');
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Never run as a page; an image never changes, so the browser keeps it for the session
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
    return new StreamableFile(body);
  }
}
