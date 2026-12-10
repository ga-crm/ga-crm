import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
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
import { IdPipe } from '../../../common/pagination.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { sendWorkbook, XLSX } from '../shared/import-workbook.util.js';
import {
  AddImportRowsDto,
  CreateImportDto,
  ListImportErrorsQueryDto,
  ListImportsQueryDto,
} from './import-session.dto.js';
import { ImportHistoryService } from './import-history.service.js';
import { ImportRowsService } from './import-rows.service.js';
import { ImportSessionService } from './import-session.service.js';

/** Section 17.10 */
@ApiTags('Imports')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('imports')
export class ImportSessionsController {
  constructor(
    private readonly sessions: ImportSessionService,
    private readonly rows: ImportRowsService,
    private readonly history: ImportHistoryService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Lịch sử nhập dữ liệu',
    description: 'Lần nhập của mình; `imports.view_all` xem của cả GA.',
  })
  list(@CurrentActor() actor: Actor, @Query() query: ListImportsQueryDto) {
    return this.history.list(actor, query);
  }

  /** Decided 11/12/2026: the people whose imports the history can be narrowed to. */
  @Get('uploaders')
  @RequirePermissions(Permission.ImportsViewAll)
  @ApiOperation({ summary: 'Những người đã nhập dữ liệu trong GA (bộ lọc)' })
  uploaders(@CurrentActor() actor: Actor) {
    return this.history.uploaders(actor);
  }

  @Post()
  @RequireAnyPermission(Permission.ImportsUpload, Permission.LeadsImport)
  @ApiOperation({
    summary: 'Bắt đầu lần nhập, trả về kế hoạch từng sheet',
    description:
      'Hủy lần nhập chưa xác nhận trước đó của chính người dùng (IMP-2). SUCCESS cần `scope`: chỉ các sheet của scope đó được nhập, sheet khác báo `other_scope`. LEADS nhận đúng một sheet.',
  })
  create(@CurrentActor() actor: Actor, @Body() dto: CreateImportDto) {
    return this.sessions.create(actor, dto);
  }

  @Post(':id/rows')
  @RequireAnyPermission(Permission.ImportsUpload, Permission.LeadsImport)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Gửi một đợt tối đa 500 dòng',
    description:
      'Lỗi: `import_not_open`, `sheet_not_ready`, `import_too_large`.',
  })
  addRows(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: AddImportRowsDto,
  ) {
    return this.rows.addRows(actor, id, dto);
  }

  @Post(':id/cancel')
  @RequireAnyPermission(Permission.ImportsUpload, Permission.LeadsImport)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Hủy lần nhập chưa xác nhận',
    description: 'Lỗi: `import_not_open`.',
  })
  cancel(@CurrentActor() actor: Actor, @Param('id', IdPipe) id: string) {
    return this.sessions.cancel(actor, id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết lần nhập và số lượng từng sheet' })
  detail(@CurrentActor() actor: Actor, @Param('id', IdPipe) id: string) {
    return this.history.detail(actor, id);
  }

  @Get(':id/errors')
  @ApiOperation({
    summary: 'Danh sách lỗi và cảnh báo (tối đa 500 dòng mỗi trang)',
  })
  errors(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Query() query: ListImportErrorsQueryDto,
  ) {
    return this.history.listErrors(actor, id, query);
  }

  @Get(':id/report.xlsx')
  @ApiOperation({ summary: 'Tải báo cáo lỗi (IMP-10)' })
  @ApiProduces(XLSX)
  async report(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Res() res: Response,
  ): Promise<void> {
    sendWorkbook(
      res,
      'Bao_cao_loi_nhap_du_lieu.xlsx',
      await this.history.report(actor, id),
    );
  }
}
