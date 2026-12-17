import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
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
import { readPhoto } from './user-avatar-image.util.js';
import { UserAvatarService } from './user-avatar.service.js';

/** Decided 18/12/2026 (owner): a person's own photo, shown round. */
@ApiTags('Users')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('users')
export class UserAvatarController {
  constructor(private readonly avatars: UserAvatarService) {}

  @Put('me/avatar')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({
    summary: 'Đổi ảnh đại diện của mình (JPEG, PNG, WebP; tối đa 5 MB)',
    description:
      'Ảnh được cắt vuông 256 px ở giữa và lưu dạng WebP, bỏ thông tin vị trí. Lỗi: `image_type`, `image_too_large`, `image_unreadable`, `storage_unavailable`.',
  })
  async upload(
    @CurrentActor() actor: Actor,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.avatars.upload(actor, await readPhoto(req, res));
  }

  @Delete('me/avatar')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Bỏ ảnh đại diện của mình' })
  remove(@CurrentActor() actor: Actor): Promise<void> {
    return this.avatars.remove(actor);
  }

  @Get(':id/avatar')
  @ApiOperation({ summary: 'Ảnh đại diện của một người trong GA' })
  async open(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const body = await this.avatars.open(actor, id);
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    // The address carries the photo's time (`?v=`), so a new photo is a new address
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    return new StreamableFile(body);
  }
}
