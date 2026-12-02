import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { AssignClientsDto } from './client-assignment.dto.js';
import { ClientAssignmentService } from './client-assignment.service.js';

/** Section 17.8: "Phân công khách hàng" (ASG-1 to ASG-7). */
@ApiTags('Clients')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({
  description: 'forbidden: Marketing và Admin không có sổ khách hàng (CUS-5)',
})
@Controller('clients')
export class ClientAssignmentController {
  constructor(private readonly assignment: ClientAssignmentService) {}

  @Post('assign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Phân công khách hàng cho một đại lý, hoặc bỏ phân công',
    description:
      'ASG-1 đến ASG-4. Chủ GA hoặc người có `clients.assign`. Tối đa 200 khách; `agentCode: null` chỉ xóa liên kết MANUAL.',
  })
  @ApiNotFoundResponse({ description: 'Có mã khách không thuộc GA / phạm vi' })
  assign(@CurrentActor() actor: Actor, @Body() dto: AssignClientsDto) {
    return this.assignment.assign(actor, dto);
  }
}
