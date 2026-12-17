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
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { QuickNoteDto } from './notebook.dto.js';
import { NotebookService } from './notebook.service.js';

/** Decided 18/12/2026 (owner): "Sổ tay của tôi", quick notes only their writer reads. */
@ApiTags('Notebook')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('notebook')
export class NotebookController {
  constructor(private readonly notebook: NotebookService) {}

  @Get()
  @ApiOperation({
    summary: 'Ghi chú nhanh của chính mình, sửa gần nhất trước (tối đa 200)',
  })
  list(@CurrentActor() actor: Actor) {
    return this.notebook.list(actor);
  }

  @Post()
  @ApiOperation({
    summary: 'Ghi một ghi chú nhanh (tối đa 2000 ký tự; mỗi người tối đa 500)',
    description: 'Lỗi: `invalid_input`, `quick_note_limit`.',
  })
  add(@CurrentActor() actor: Actor, @Body() dto: QuickNoteDto) {
    return this.notebook.add(actor, dto);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sửa ghi chú nhanh của chính mình' })
  async edit(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: QuickNoteDto,
  ) {
    await this.notebook.edit(actor, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Xóa ghi chú nhanh của chính mình' })
  async remove(@CurrentActor() actor: Actor, @Param('id', IdPipe) id: string) {
    await this.notebook.remove(actor, id);
  }
}
