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
  ApiOkResponse,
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
import { DiskSpace, type DiskStatus } from '../../../core/storage/disk-space.js';
import { PlatformSettingsDto } from './platform-settings.dto.js';
import { PlatformSettingsService } from './platform-settings.service.js';

/** USER-16: switches for the whole platform, above every GA's own settings. */
@ApiTags('Platform')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden: chỉ Quản trị nền tảng' })
@RequireRoles(Role.PlatformAdmin)
@Controller('platform/settings')
export class PlatformSettingsController {
  constructor(
    private readonly platform: PlatformSettingsService,
    private readonly disk: DiskSpace,
  ) {}

  /** Decided 17/12/2026: the room left on the disk of a local object storage; low stops image uploads. */
  @Get('disk')
  @ApiOperation({ summary: 'Dung lượng ổ đĩa lưu tệp (khi kho lưu trữ chạy trên máy chủ này)' })
  diskStatus(): Promise<DiskStatus> {
    return this.disk.status();
  }

  @Get()
  @ApiOperation({ summary: 'Cài đặt nền tảng' })
  @ApiOkResponse({ type: PlatformSettingsDto })
  get(): Promise<PlatformSettingsDto> {
    return this.platform.settings();
  }

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Lưu cài đặt nền tảng',
    description:
      'Tắt `mfaEnforced`: không tài khoản nào bị buộc cài xác thực hai lớp, ở mọi GA; người đã bật vẫn phải nhập mã (USER-16). Có kiểm toán `SETTINGS_CHANGE`.',
  })
  @ApiNoContentResponse()
  async update(
    @CurrentActor() actor: Actor,
    @Body() dto: PlatformSettingsDto,
  ): Promise<void> {
    await this.platform.updateSettings(actor, dto);
  }
}
