import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { Permission } from '../../../common/rbac.js';
import { assertSyncs } from './google-sheet.access.js';
import {
  ConfirmHandoversDto,
  EnableGoogleSheetDto,
  ReadGoogleSheetDto,
  RunGoogleSheetDto,
  SaveGoogleSheetDto,
  SheetKindDto,
} from './google-sheet.dto.js';
import { GoogleSheetHandoverService } from './google-sheet-handover.service.js';
import { GoogleSheetLinkService } from './google-sheet-link.service.js';
import { GoogleSheetSyncService } from './google-sheet-sync.service.js';
import type { SheetKind } from './google-sheet.types.js';

const kindOf = (params: SheetKindDto) => params.kind.toUpperCase() as SheetKind;

/** Decided 23/12/2026 (owner), and 24/12/2026 for clients: the GA's Google Sheets, read into the CRM. */
@ApiTags('Imports')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@RequirePermissions(Permission.ImportsReview)
@Controller('imports/google-sheet/:kind')
export class GoogleSheetController {
  constructor(
    private readonly links: GoogleSheetLinkService,
    private readonly sync: GoogleSheetSyncService,
    private readonly handovers: GoogleSheetHandoverService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Google Sheet đang liên kết và lần đồng bộ gần nhất',
    description:
      '`email` là địa chỉ cần chia sẻ sheet; null khi máy chủ chưa có khóa Google.',
  })
  view(@CurrentActor() actor: Actor, @Param() params: SheetKindDto) {
    return this.links.view(actor, kindOf(params));
  }

  @Get('setup')
  @ApiOperation({ summary: 'Cột và tư vấn viên để ghép (IMP-23, IMP-24)' })
  setup(@CurrentActor() actor: Actor, @Param() params: SheetKindDto) {
    return this.links.setup(actor, kindOf(params));
  }

  @Get('problems')
  @ApiOperation({ summary: 'Các ô lỗi đang chặn đồng bộ, kèm link mở đúng ô' })
  problems(@CurrentActor() actor: Actor, @Param() params: SheetKindDto) {
    return this.links.problems(actor, kindOf(params));
  }

  @Post('read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Đọc tab, tiêu đề và tên tư vấn viên để ghép (IMP-23, IMP-24)',
  })
  read(
    @CurrentActor() actor: Actor,
    @Param() params: SheetKindDto,
    @Body() dto: ReadGoogleSheetDto,
  ) {
    return this.links.read(actor, kindOf(params), dto);
  }

  @Put()
  @ApiOperation({ summary: 'Lưu liên kết và ghép cột' })
  save(
    @CurrentActor() actor: Actor,
    @Param() params: SheetKindDto,
    @Body() dto: SaveGoogleSheetDto,
  ) {
    return this.links.save(actor, kindOf(params), dto);
  }

  @Put('enabled')
  @ApiOperation({ summary: 'Bật hoặc tắt tự đồng bộ 15 phút một lần' })
  enable(
    @CurrentActor() actor: Actor,
    @Param() params: SheetKindDto,
    @Body() dto: EnableGoogleSheetDto,
  ) {
    return this.links.setEnabled(actor, kindOf(params), dto.enabled);
  }

  @Post('run')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Đồng bộ ngay, hoặc chỉ kiểm tra với `checkOnly`',
    description:
      'Còn lỗi hoặc cảnh báo thì không ghi dòng nào; kết quả nằm trong `link.status`.',
  })
  async run(
    @CurrentActor() actor: Actor,
    @Param() params: SheetKindDto,
    @Body() dto: RunGoogleSheetDto,
  ) {
    const kind = kindOf(params);
    await this.sync.run(assertSyncs(actor, kind), kind, dto.checkOnly);
    return this.links.view(actor, kindOf(params));
  }

  @Post('handovers')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Giám đốc GA xác nhận sheet đổi tư vấn viên của hợp đồng, khách',
    description:
      'Rồi kiểm tra lại sheet; đang bật tự đồng bộ và hết lỗi thì ghi luôn. Lỗi: `google_sheet_changed`, `google_sheet_busy`.',
  })
  async confirm(
    @CurrentActor() actor: Actor,
    @Param() params: SheetKindDto,
    @Body() dto: ConfirmHandoversDto,
  ) {
    const kind = kindOf(params);
    const { enabled } = await this.handovers.confirm(actor, kind, dto);
    await this.sync.run(assertSyncs(actor, kind), kind, !enabled);
    return this.links.view(actor, kind);
  }

  @Delete('kept-rows')
  @ApiOperation({ summary: 'Ẩn danh sách dòng CRM giữ nguyên (IMP-26)' })
  clearKept(@CurrentActor() actor: Actor, @Param() params: SheetKindDto) {
    return this.links.clearKept(actor, kindOf(params));
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Bỏ liên kết; dữ liệu đã đồng bộ vẫn giữ' })
  remove(
    @CurrentActor() actor: Actor,
    @Param() params: SheetKindDto,
  ): Promise<void> {
    return this.links.remove(actor, kindOf(params));
  }
}
