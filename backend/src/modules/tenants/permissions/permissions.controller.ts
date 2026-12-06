import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Put,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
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
import { UpdatePermissionsDto } from './permissions.dto.js';
import { TenantPermissionsService } from './tenant-permissions.service.js';

@ApiTags('Permissions')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden: chỉ Giám đốc GA và Quản trị viên' })
@RequireRoles(Role.GAD, Role.Admin)
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly permissions: TenantPermissionsService) {}

  @Get()
  @ApiOperation({
    summary: 'Ma trận phân quyền của GA',
    description: 'Giám đốc GA và Quản trị viên',
  })
  get(@CurrentActor() actor: Actor) {
    return this.permissions.matrix({ tenantId: actor.tenantId! });
  }

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Cập nhật ma trận phân quyền',
    description:
      'Giám đốc GA và Quản trị viên. Có hiệu lực ở request kế tiếp, ghi kiểm toán PERMISSION_CHANGE.',
  })
  @ApiNoContentResponse()
  async update(
    @CurrentActor() actor: Actor,
    @Body() dto: UpdatePermissionsDto,
  ): Promise<void> {
    // Copy into a plain object: class instances do not serialise cleanly into a Mixed field
    await this.permissions.updateGrants(
      { tenantId: actor.tenantId! },
      actor.id,
      {
        ...dto.grants,
      },
    );
  }
}
