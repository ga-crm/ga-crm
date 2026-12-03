import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentActor,
  RequireAnyPermission,
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { notFound } from '../../../common/errors.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { sendWorkbook, XLSX } from '../shared/import-workbook.util.js';
import { MatchAgentsDto } from './import-templates.dto.js';
import { ImportTemplatesService } from './import-templates.service.js';
import { TEMPLATE_FILES } from './template-files.constants.js';

/** Section 17.10 */
@ApiTags('Imports')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('imports')
export class ImportTemplatesController {
  constructor(private readonly templates: ImportTemplatesService) {}

  @Get('templates/:file')
  @RequireAnyPermission(Permission.ImportsUpload, Permission.LeadsImport)
  @ApiOperation({
    summary: 'Tải file mẫu (IMP-11)',
    description:
      '`templates/CLIENTS.xlsx` (khách hàng, hợp đồng: 02-05), `templates/AGENTS.xlsx` (cây đại lý: 01), `templates/ACTIVITIES.xlsx` (hoạt động: 07) hoặc `templates/LEADS.xlsx`.',
  })
  @ApiProduces(XLSX)
  async template(
    @CurrentActor() actor: Actor,
    @Param('file') file: string,
    @Res() res: Response,
  ): Promise<void> {
    const template = TEMPLATE_FILES[file];
    if (!template) throw notFound();
    sendWorkbook(
      res,
      template.name,
      await this.templates.template(actor, template.kind, template.only),
    );
  }

  @Get('lead-setup')
  @RequirePermissions(Permission.LeadsImport)
  @ApiOperation({
    summary: 'Cột và đại lý cho màn hình ánh xạ (IMP-23, IMP-24)',
    description: 'Quyền: `leads.import`.',
  })
  leadSetup(@CurrentActor() actor: Actor) {
    return this.templates.leadSetup(actor);
  }

  @Post('lead-agents/match')
  @RequirePermissions(Permission.LeadsImport)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Tự ghép tên trong file với đại lý (IMP-24)',
    description: 'Quyền: `leads.import`.',
  })
  matchAgents(@CurrentActor() actor: Actor, @Body() dto: MatchAgentsDto) {
    return this.templates.matchAgents(actor, dto.values);
  }
}
