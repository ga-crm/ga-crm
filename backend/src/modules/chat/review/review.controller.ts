import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  RequireRoles,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { MessagesQueryDto } from '../messages/messages.dto.js';
import { ReviewQueryDto } from './review.dto.js';
import { ReviewService } from './review.service.js';

/** K3: the GA head looks through the GA's conversations; reading one is audited (CHAT_READ). */
@ApiTags('Chat')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('chat')
export class ChatReviewController {
  constructor(private readonly review: ReviewService) {}

  @Get('review')
  @RequireRoles(Role.GAD, Role.Admin)
  @ApiOperation({
    summary: 'Chủ GA: mọi cuộc trò chuyện của GA',
    description:
      'Chỉ tên nhóm và thành viên. Đọc nội dung qua route bên dưới, có ghi audit.',
  })
  reviewList(@CurrentActor() actor: Actor, @Query() query: ReviewQueryDto) {
    return this.review.reviewList(actor, query);
  }

  @Get('review/:id/messages')
  @RequireRoles(Role.GAD, Role.Admin)
  @ApiOperation({
    summary: 'Chủ GA đọc một cuộc trò chuyện (ghi audit CHAT_READ)',
  })
  reviewMessages(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Query() query: MessagesQueryDto,
  ) {
    return this.review.reviewMessages(actor, id, query);
  }
}
