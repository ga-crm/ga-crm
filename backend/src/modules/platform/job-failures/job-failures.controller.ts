import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  RequireRoles,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import {
  JobFailuresPageDto,
  ListJobFailuresQueryDto,
} from './job-failures.dto.js';
import { JobFailuresConsoleService } from './job-failures.service.js';

/** Section 8.2: background jobs that failed for good, for the Platform Admin to see and re-run. */
@ApiTags('Platform')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden: chỉ Quản trị nền tảng' })
@RequireRoles(Role.PlatformAdmin)
@Controller('platform/job-failures')
export class JobFailuresController {
  constructor(private readonly jobFailures: JobFailuresConsoleService) {}

  @Get()
  @ApiOperation({
    summary: 'Job nền hỏng hẳn',
    description:
      'Mới nhất trước. Không có dữ liệu cá nhân. Ghi kiểm toán `CROSS_TENANT_READ`.',
  })
  @ApiOkResponse({ type: JobFailuresPageDto })
  list(
    @CurrentActor() actor: Actor,
    @Query() query: ListJobFailuresQueryDto,
  ): Promise<JobFailuresPageDto> {
    return this.jobFailures.list(actor, query);
  }

  @Post(':id/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Chạy lại một job hỏng hẳn',
    description:
      'Worker chạy lại job sau khoảng một giây và ghi kết quả vào dòng (`retry.status`). Có kiểm toán.',
  })
  @ApiAcceptedResponse()
  @ApiConflictResponse({
    description:
      'job_scheduled_round, job_gone, job_not_retryable, job_already_retried',
  })
  async retry(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
  ): Promise<void> {
    await this.jobFailures.retry(actor, id);
  }
}
