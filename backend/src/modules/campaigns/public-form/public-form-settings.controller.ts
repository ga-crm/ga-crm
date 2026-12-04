import { Body, Controller, Param, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { PublicFormSettingsDto } from './public-form.dto.js';
import { PublicFormService } from './public-form.service.js';

/** Section 17.9: the public form's settings on its campaign (CMP-4, CMP-5). */
@ApiTags('Campaigns')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('campaigns')
export class PublicFormSettingsController {
  constructor(private readonly forms: PublicFormService) {}

  @Put(':id/form')
  @ApiOperation({
    summary: 'Cài đặt form công khai của chiến dịch (CMP-4)',
    description:
      'campaigns.manage. Mã link (slug) giữ nguyên sau lần đầu để QR đã in vẫn dùng được.',
  })
  configureForm(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() dto: PublicFormSettingsDto,
  ) {
    return this.forms.configure(actor, id, dto);
  }
}
