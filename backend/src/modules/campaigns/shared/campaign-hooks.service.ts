import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { CampaignStoreService } from '../../leads/leads.api.js';
import {
  campaignIdsByName,
  campaignNames,
  moveMemberships,
  registerMember,
  requireCampaign,
} from './campaign-store.queries.js';

/**
 * leads needs to read `campaigns` and write `campaign_members`, which this module owns, but this
 * module calls leads. So leads declares what it needs (CampaignStore) and this registers it at
 * start-up (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class CampaignHooksService implements OnModuleInit {
  constructor(private readonly store: CampaignStoreService) {}

  onModuleInit(): void {
    this.store.register({
      requireCampaign,
      campaignNames,
      campaignIdsByName,
      registerMember,
      moveMemberships,
    });
  }
}
