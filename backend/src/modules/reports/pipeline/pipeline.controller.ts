import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { PipelineService } from './pipeline.service.js';

/** Section 17.13: R5 in the agent-tree layout (RPT-1). Who sees what: RPT-3. */
@ApiTags('Reports')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('reports')
export class PipelineController {
  constructor(private readonly pipelineReport: PipelineService) {}

  @Get('pipeline')
  @ApiOperation({
    summary: 'R5 Pipeline theo đội',
    description:
      'Lead đang trong pipeline theo đại lý và giai đoạn, giá trị dự kiến, số ngày ở giai đoạn. Không theo kỳ.',
  })
  pipeline(@CurrentActor() actor: Actor) {
    return this.pipelineReport.pipeline(actor);
  }
}
