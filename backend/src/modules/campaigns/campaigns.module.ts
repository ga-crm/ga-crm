import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.api.js';
import { AccessModule } from '../access/access.api.js';
import { TurnstileVerifier } from './adapters/turnstile.adapter.js';
import { CampaignDetailService } from './management/campaign-detail.service.js';
import { CampaignsController } from './management/campaigns.controller.js';
import { CampaignsService } from './management/campaigns.service.js';
import { CampaignMembersController } from './members/campaign-members.controller.js';
import { CampaignMembersService } from './members/campaign-members.service.js';
import { PublicFormService } from './public-form/public-form.service.js';
import { PublicFormSettingsController } from './public-form/public-form-settings.controller.js';
import { PublicFormsController } from './public-form/public-forms.controller.js';
import { CampaignHooksService } from './shared/campaign-hooks.service.js';

/** Chapter 11 (CMP), with the public lead form (CMP-4). */
@Module({
  imports: [AccessModule, LeadsModule],
  controllers: [
    CampaignsController,
    PublicFormSettingsController,
    CampaignMembersController,
    PublicFormsController,
  ],
  providers: [
    CampaignsService,
    CampaignMembersService,
    CampaignDetailService,
    PublicFormService,
    TurnstileVerifier,
    CampaignHooksService,
  ],
})
export class CampaignsModule {}
