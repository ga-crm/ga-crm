import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';

/** CMP-4: the campaign a public form belongs to, as the form hands it to leads. */
export interface FormCampaign {
  id: string;
  tenantId: string;
  name: string;
  channel: string | null;
  type: string;
}

/** What leads asks of campaigns and their members, inside the caller's transaction. */
export interface CampaignStore {
  /** A campaign given with a lead must be one of the GA's (400 campaign_not_found). */
  requireCampaign(db: EntityManager, scope: Scope, id: string): Promise<void>;
  /** The names of these campaigns of the GA, by id. */
  campaignNames(
    db: EntityManager,
    scope: Scope,
    ids: string[],
  ): Promise<Map<string, string>>;
  /**
   * IMP-28, changed 22/12/2026 (owner): the GA's campaigns a file may name, by name without case or
   * marks. A file never creates one.
   */
  campaignsByName(
    db: EntityManager,
    scope: Scope,
  ): Promise<Map<string, { id: string; name: string }>>;
  /** CMP-2: registering on a seminar's form makes the person a registered member. */
  registerMember(
    db: EntityManager,
    tenantId: string,
    campaignId: string,
    leadId: string,
    now: Date,
  ): Promise<void>;
  /** LEAD-41: `move` is [tenant, merged lead, kept lead]. */
  moveMemberships(db: EntityManager, move: string[]): Promise<void>;
}

/**
 * `campaigns` and `campaign_members` belong to the campaigns module, which depends on this one. So
 * this module declares what it needs and campaigns registers it at start-up instead of being
 * imported (docs/kien-truc-backend.md, section 6.2). clients reads campaign names through it too.
 */
@Injectable()
export class CampaignStoreService {
  private store?: CampaignStore;

  register(store: CampaignStore): void {
    this.store = store;
  }

  get(): CampaignStore {
    if (!this.store)
      throw new Error(
        'Nothing has registered the campaign store (campaigns module)',
      );
    return this.store;
  }
}
