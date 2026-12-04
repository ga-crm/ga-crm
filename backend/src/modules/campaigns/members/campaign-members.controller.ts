import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { AddMembersDto, UpdateMemberDto } from './campaign-members.dto.js';
import { CampaignMembersService } from './campaign-members.service.js';

/** Section 17.9: the people of a seminar (CMP-2). */
@ApiTags('Campaigns')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('campaigns')
export class CampaignMembersController {
  constructor(private readonly members: CampaignMembersService) {}

  @Post(':id/members')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Mời / đăng ký lead vào hội thảo',
    description:
      'CMP-2. Tối đa 200 lead; ATTENDED ghi liên hệ SEMINAR trên lead.',
  })
  @ApiParam({ name: 'id' })
  @ApiConflictResponse({ description: 'campaign_not_seminar' })
  addMembers(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() dto: AddMembersDto,
  ) {
    return this.members.addMembers(actor, id, dto);
  }

  @Patch(':id/members/:leadId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Đổi trạng thái người tham dự',
    description: 'CMP-2: người có campaigns.manage hoặc người được giao lead.',
  })
  @ApiParam({ name: 'id' })
  @ApiParam({ name: 'leadId' })
  @ApiNoContentResponse()
  async updateMember(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Param('leadId') leadId: string,
    @Body() dto: UpdateMemberDto,
  ): Promise<void> {
    await this.members.updateMember(actor, id, leadId, dto);
  }
}
