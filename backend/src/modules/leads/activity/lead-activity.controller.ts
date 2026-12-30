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
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import {
  AddCommentDto,
  AddLeadActivityDto,
  AddLeadNoteDto,
  AddNoteImagesDto,
  AddTaskDto,
  EditNoteDto,
  MentionQueryDto,
  UpdateTaskDto,
} from './lead-activity.dto.js';
import { LeadCommentsService } from './lead-comments.service.js';
import { LeadNotesService } from './lead-notes.service.js';
import { LeadTasksService } from './lead-tasks.service.js';

/** Section 17.7: notes, contacts, comments and tasks on a lead (NOTE, CMT, TASK rules). */
@ApiTags('Leads')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('leads')
export class LeadActivityController {
  constructor(
    private readonly notes: LeadNotesService,
    private readonly comments: LeadCommentsService,
    private readonly tasks: LeadTasksService,
  ) {}

  @Post(':id/notes')
  @ApiOperation({
    summary: 'Thêm ghi chú',
    description: 'Lỗi: `lead_not_yours`.',
  })
  addNote(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: AddLeadNoteDto,
  ) {
    return this.notes.addNote(actor, id, dto.body, dto.imageIds);
  }

  @Patch(':id/notes/:noteId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Sửa ghi chú của mình (NOTE-8)',
    description:
      'Tác giả, trong 24 giờ; bản cũ giữ trong lịch sử. Lỗi: `note_not_editable`.',
  })
  @ApiNoContentResponse()
  async editNote(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('noteId', IdPipe) noteId: string,
    @Body() dto: EditNoteDto,
  ): Promise<void> {
    await this.notes.editNote(actor, id, noteId, dto);
  }

  @Delete(':id/notes/:noteId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Xóa ghi chú của mình (NOTE-8)',
    description:
      'Tác giả, trong 24 giờ, chỉ ghi chú thường (không xóa liên hệ). Lỗi: `note_not_editable`.',
  })
  @ApiNoContentResponse()
  async deleteNote(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('noteId', IdPipe) noteId: string,
  ): Promise<void> {
    await this.notes.deleteNote(actor, id, noteId);
  }

  @Post(':id/notes/:noteId/images')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Gắn ảnh vào ghi chú của mình (ghi chú ban đầu của lead vừa thêm)',
    description: 'Tác giả, trong 24 giờ, tối đa 5 ảnh. Lỗi: `note_not_editable`.',
  })
  @ApiNoContentResponse()
  async addNoteImages(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('noteId', IdPipe) noteId: string,
    @Body() dto: AddNoteImagesDto,
  ): Promise<void> {
    await this.notes.addNoteImages(actor, id, noteId, dto.imageIds);
  }

  @Post(':id/activities')
  @ApiOperation({
    summary: 'Ghi nhận lượt liên hệ (NOTE-4)',
    description: 'Lỗi: `lead_not_yours`.',
  })
  addActivity(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: AddLeadActivityDto,
  ) {
    return this.notes.addActivity(actor, id, dto);
  }

  @Post(':id/comments')
  @ApiOperation({ summary: 'Thêm góp ý (CMT-1)' })
  addComment(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: AddCommentDto,
  ) {
    return this.comments.addComment(actor, id, dto);
  }

  @Get(':id/mentionable')
  @ApiOperation({
    summary: 'Người có thể @nhắc tên trong góp ý (CMT-5)',
    description: 'Tối đa 8 người dùng đang hoạt động thấy lead này.',
  })
  mentionable(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Query() query: MentionQueryDto,
  ) {
    return this.comments.mentionable(actor, id, query.q);
  }

  @Post(':id/tasks')
  @ApiOperation({
    summary: 'Thêm việc cần làm',
    description: 'Lỗi: `lead_not_yours`.',
  })
  addTask(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: AddTaskDto,
  ) {
    return this.tasks.addTask(actor, id, dto);
  }

  @Patch(':id/tasks/:taskId')
  @ApiOperation({
    summary: 'Sửa, hoàn thành hoặc mở lại việc cần làm',
    description: 'Lỗi: `lead_not_yours`.',
  })
  updateTask(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('taskId', IdPipe) taskId: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasks.updateTask(actor, id, taskId, dto);
  }
}
