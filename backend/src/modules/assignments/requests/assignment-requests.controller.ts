import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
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
import type { Actor } from '../../../common/rbac.js';
import {
  ApproveAssignmentDto,
  ListAssignmentRequestsDto,
  RejectAssignmentDto,
} from './assignment-requests.dto.js';
import { AssignmentsService } from './assignment-requests.service.js';

/** Decided 27/11/2026: assignments waiting for the GA director. */
@ApiTags('Assignment requests')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('assignment-requests')
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get()
  @ApiOperation({
    summary: 'Yêu cầu phân công',
    description:
      'Giám đốc GA thấy mọi yêu cầu của GA; người khác thấy yêu cầu của mình. Không trả số điện thoại khách.',
  })
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListAssignmentRequestsDto,
  ) {
    return this.assignments.list(actor, query.status);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Duyệt yêu cầu',
    description:
      'Phân công và rời hỗ trợ: chỉ Giám đốc GA, có hiệu lực như Giám đốc tự làm. Yêu cầu người hỗ trợ: Giám đốc GA hoặc Quản trị viên, gửi kèm `userId` người được chọn.',
  })
  @ApiConflictResponse({ description: 'request_decided' })
  approve(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() dto: ApproveAssignmentDto,
  ) {
    return this.assignments.approve(actor, id, dto.userId);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Từ chối yêu cầu phân công',
    description: 'Chỉ Giám đốc GA.',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'request_decided' })
  async reject(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() dto: RejectAssignmentDto,
  ): Promise<void> {
    await this.assignments.reject(actor, id, dto.note);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Rút yêu cầu phân công',
    description: 'Người gửi rút yêu cầu còn chờ duyệt.',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'request_decided' })
  async cancel(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
  ): Promise<void> {
    await this.assignments.cancel(actor, id);
  }
}
