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
import { ImportCommitService } from './import-commit.service.js';

/** Section 17.10 */
@ApiTags('Imports')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('imports')
export class ImportCommitController {
  constructor(private readonly commits: ImportCommitService) {}

  @Post(':id/commit')
  @RequireAnyPermission(Permission.ImportsUpload, Permission.LeadsImport)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Xác nhận ghi dữ liệu',
    description: 'Lỗi: `import_not_validated`.',
  })
  commit(@CurrentActor() actor: Actor, @Param('id', IdPipe) id: string) {
    return this.commits.commit(actor, id);
  }
}
