import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  RequireAnyPermission,
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe, PageQueryDto } from '../../../common/pagination.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import {
  EditImportRowDto,
  ImportNoteDto,
  ImportRowsQueryDto,
  RevertImportDto,
} from './import-review.dto.js';
import { ImportRevertService } from './import-revert.service.js';
import { ImportRowReviewService } from './import-row-review.service.js';
import { ImportReviewService } from './import-review.service.js';

/** Decided 11/12/2026: staff files wait for the GA director or Admin. */
@ApiTags('Imports')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('imports')
export class ImportReviewController {
  constructor(
    private readonly reviews: ImportReviewService,
    private readonly reverts: ImportRevertService,
    private readonly rowReviews: ImportRowReviewService,
  ) {}

  @Post(':id/submit')
  @RequireAnyPermission(Permission.ImportsUpload, Permission.LeadsImport)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Gửi lần nhập đã kiểm tra cho Giám đốc GA hoặc Admin duyệt',
    description: 'Lỗi: `import_not_validated`.',
  })
  submit(@CurrentActor() actor: Actor, @Param('id', IdPipe) id: string) {
    return this.reviews.submit(actor, id);
  }

  @Post(':id/approve')
  @RequirePermissions(Permission.ImportsReview)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Duyệt và ghi lần nhập, theo người đã nhập',
    description: 'Lỗi: `import_not_pending`, `import_uploader_inactive`.',
  })
  approve(@CurrentActor() actor: Actor, @Param('id', IdPipe) id: string) {
    return this.reviews.approve(actor, id);
  }

  @Post(':id/reject')
  @RequirePermissions(Permission.ImportsReview)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Từ chối lần nhập kèm ghi chú cho người nhập',
    description: 'Lỗi: `import_not_pending`.',
  })
  reject(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: ImportNoteDto,
  ) {
    return this.reviews.reject(actor, id, dto.note);
  }

  @Get(':id/created')
  @RequirePermissions(Permission.ImportsReview)
  @ApiOperation({
    summary:
      'Các lead hoặc khách hàng do một lần nhập đã ghi tạo ra, kèm dữ liệu sẽ mất khi xóa',
    description: 'Lỗi: `import_not_committed`.',
  })
  created(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Query() query: PageQueryDto,
  ) {
    return this.reverts.created(actor, id, query);
  }

  @Post(':id/revert')
  @RequirePermissions(Permission.ImportsReview)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Xóa dữ liệu một lần nhập đã ghi tạo ra, toàn bộ hoặc các bản ghi đã chọn',
    description:
      'Xóa hẳn lead (file lead) hoặc khách hàng, hợp đồng (file khách hàng) do lần nhập tạo; bản ghi chỉ được cập nhật giữ nguyên. Có `ids` thì chỉ xóa các bản ghi đó và lần nhập vẫn ở trạng thái đã ghi. Lỗi: `import_not_committed`.',
  })
  revert(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: RevertImportDto,
  ) {
    return this.reverts.revert(actor, id, dto.note, dto.ids);
  }

  @Get(':id/rows')
  @RequireAnyPermission(
    Permission.ImportsUpload,
    Permission.LeadsImport,
    Permission.ImportsViewAll,
  )
  @ApiOperation({
    summary: 'Các dòng của một sheet đã kiểm tra, chưa ghi, kèm lỗi từng ô',
    description:
      'Ô liên lạc (số điện thoại, email, địa chỉ, ghi chú chăm sóc) bị che với người không phải người nhập hoặc Giám đốc GA.',
  })
  rowsOf(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Query() query: ImportRowsQueryDto,
  ) {
    return this.rowReviews.list(actor, id, query);
  }

  @Patch(':id/rows/:rowId')
  @RequirePermissions(Permission.ImportsReview)
  @ApiOperation({
    summary: 'Người duyệt sửa các ô của một dòng trong file chờ duyệt',
    description:
      'File được kiểm tra lại theo người nhập. Lỗi: `import_not_pending`, `import_uploader_inactive`.',
  })
  editRow(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('rowId', IdPipe) rowId: string,
    @Body() dto: EditImportRowDto,
  ) {
    return this.rowReviews.edit(actor, id, rowId, dto.cells);
  }

  @Delete(':id/rows/:rowId')
  @RequirePermissions(Permission.ImportsReview)
  @ApiOperation({
    summary: 'Người duyệt bỏ một dòng khỏi file chờ duyệt',
    description:
      'Dòng bị bỏ không được ghi. Lỗi: `import_not_pending`, `import_uploader_inactive`.',
  })
  removeRow(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Param('rowId', IdPipe) rowId: string,
  ) {
    return this.rowReviews.remove(actor, id, rowId);
  }
}
