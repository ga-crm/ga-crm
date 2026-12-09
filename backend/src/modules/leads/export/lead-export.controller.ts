import { Controller, Get, Query, Res } from '@nestjs/common';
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
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { sendXlsx, XLSX_MIME } from '../../../common/xlsx.js';
import { ListLeadsQueryDto } from '../list/lead-list.dto.js';
import { LeadExportService } from './lead-export.service.js';

/** Decided 03/12/2026: the lead list as the customer's lead file. Registered before `leads/:id`. */
@ApiTags('Leads')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('leads')
export class LeadExportController {
  constructor(private readonly exports: LeadExportService) {}

  @Get('export.xlsx')
  @RequirePermissions(Permission.ExportsData)
  @ApiOperation({
    summary: 'Tải danh sách lead theo bộ lọc (file mẫu 11 cột)',
    description:
      'Cùng bộ lọc và thứ tự với danh sách, tối đa 20.000 lead (`export_too_large`). Số điện thoại bị che trừ lead của chính người tải; Giám đốc GA thấy hết (PDP-3). Ghi kiểm toán EXPORT.',
  })
  @ApiProduces(XLSX_MIME)
  async export(
    @CurrentActor() actor: Actor,
    @Query() query: ListLeadsQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.exports.export(actor, query);
    sendXlsx(res, file.fileName, file.content);
  }
}
