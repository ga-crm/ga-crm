import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { ExportReportDto } from './export.dto.js';
import { ExportService } from './export.service.js';

/** Section 17.13: RPT-6, an export of a report is audited. */
@ApiTags('Reports')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('reports')
export class ExportController {
  constructor(private readonly exports: ExportService) {}

  @Post('exports')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Ghi nhận xuất báo cáo',
    description:
      'RPT-6: cần exports.data; ghi kiểm toán EXPORT kèm kỳ báo cáo.',
  })
  @ApiNoContentResponse()
  async export(
    @CurrentActor() actor: Actor,
    @Body() dto: ExportReportDto,
  ): Promise<void> {
    await this.exports.recordExport(actor, dto);
  }
}
