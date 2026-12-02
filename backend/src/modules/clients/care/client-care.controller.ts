import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import {
  AddActivityDto,
  AddCommentDto,
  AddNoteDto,
  MentionQueryDto,
} from '../../leads/leads.api.js';
import { ClientCommentsService } from './client-comments.service.js';
import { ClientNotesService } from './client-notes.service.js';

/** Section 17.8: notes, contacts and comments on a client (NOTE-1, NOTE-2, NOTE-5, CMT-5). */
@ApiTags('Clients')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({
  description: 'forbidden: Marketing và Admin không có sổ khách hàng (CUS-5)',
})
@Controller('clients')
export class ClientCareController {
  constructor(
    private readonly notes: ClientNotesService,
    private readonly comments: ClientCommentsService,
  ) {}

  @Post(':clientId/notes')
  @ApiOperation({
    summary: 'Ghi chú cho khách hàng',
    description: 'NOTE-1, NOTE-5: người sở hữu khách và Chủ GA.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiCreatedResponse({ description: '{ id }' })
  addNote(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Body() dto: AddNoteDto,
  ) {
    return this.notes.addNote(actor, clientId, dto);
  }

  @Post(':clientId/comments')
  @ApiOperation({
    summary: 'Góp ý trên khách hàng (CMT-5)',
    description:
      'Ai thấy khách hàng thì góp ý được (quản lý tuyến, người sở hữu). `mentions`: người được @nhắc tên, phải thấy khách hàng (`mention_not_visible`).',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiCreatedResponse({ description: '{ id }' })
  addComment(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Body() dto: AddCommentDto,
  ) {
    return this.comments.addComment(actor, clientId, dto);
  }

  @Get(':clientId/mentionable')
  @ApiOperation({
    summary: 'Người có thể @nhắc tên trong góp ý (CMT-5)',
    description: 'Tối đa 8 người dùng đang hoạt động thấy khách hàng này.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  mentionable(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Query() query: MentionQueryDto,
  ) {
    return this.comments.mentionable(actor, clientId, query.q);
  }

  @Post(':clientId/activities')
  @ApiOperation({
    summary: 'Ghi nhận liên hệ với khách hàng',
    description: 'NOTE-2: thời điểm có thể ở quá khứ, không ở tương lai.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiCreatedResponse({ description: '{ id }' })
  addActivity(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Body() dto: AddActivityDto,
  ) {
    return this.notes.addActivity(actor, clientId, dto);
  }
}
