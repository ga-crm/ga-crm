import { Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  RequireAnyPermission,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { IdPipe } from '../../../common/pagination.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { ImportValidationService } from './import-validation.service.js';

/** Section 17.10 */
@ApiTags('Imports')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('imports')
export class ImportValidationController {
  constructor(private readonly validation: ImportValidationService) {}

  @Post(':id/validate')
  @RequireAnyPermission(Permission.ImportsUpload, Permission.LeadsImport)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Kiểm tra chéo và tạo bản xem trước',
    description: 'Chưa ghi gì vào dữ liệu thật. Lỗi: `import_not_open`.',
  })
  validate(@CurrentActor() actor: Actor, @Param('id', IdPipe) id: string) {
    return this.validation.validate(actor, id);
  }
}
