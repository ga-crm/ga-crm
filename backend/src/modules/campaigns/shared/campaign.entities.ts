import { Column, Entity, PrimaryColumn } from 'typeorm';

/** CMP-1 + section 18.9 */
export const CAMPAIGN_TYPES = [
  'ADS',
  'SEMINAR',
  'TELESALES',
  'REFERRAL',
  'SOCIAL_ZALO',
  'EVENT',
  'OTHER',
] as const;
export type CampaignType = (typeof CAMPAIGN_TYPES)[number];
export const CAMPAIGN_STATUSES = ['PLANNED', 'ACTIVE', 'ENDED'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** CMP-4: optional fields a public form may ask for, beyond name, phone and consent. */
export const FORM_FIELDS = ['email', 'province', 'need'] as const;
export type FormField = (typeof FORM_FIELDS)[number];

export interface PublicForm {
  slug: string;
  enabled: boolean;
  fields: FormField[];
  consentText: string;
  privacyNotice: string;
  updatedAt: Date;
}

const id = () => PrimaryColumn({ type: 'uuid', default: () => 'uuidv7()' });
const text = () => Column({ type: 'text', nullable: true });
const time = () => Column({ type: 'timestamptz', nullable: true });
const ref = () => Column({ type: 'uuid', nullable: true });

/** Section 18.4 (CMP-1, CMP-2). A lead names its campaign by `campaign_id`. */
@Entity('campaigns')
export class Campaign {
  @id() id: string;
  @Column({ type: 'uuid' }) tenantId: string;
  @Column({ type: 'text' }) name: string;
  @Column({ type: 'text', default: 'OTHER' }) type: CampaignType;
  @Column({ type: 'text', default: 'ACTIVE' }) status: CampaignStatus;
  @text() channel: string | null;
  @Column({ type: 'date', nullable: true }) startDate: string | null;
  @Column({ type: 'date', nullable: true }) endDate: string | null;
  @Column({ type: 'bigint', nullable: true }) budgetVnd: string | null;
  @ref() ownerUserId: string | null;
  @text() notes: string | null;
  @time() eventAt: Date | null;
  @text() location: string | null;
  @Column({ type: 'jsonb', nullable: true }) publicForm: PublicForm | null;
  @Column({ type: 'timestamptz', default: () => 'now()' }) createdAt: Date;
  @Column({ type: 'timestamptz', default: () => 'now()' }) updatedAt: Date;
}

/** CMP-2 */
export const MEMBER_STATUSES = [
  'INVITED',
  'REGISTERED',
  'ATTENDED',
  'NO_SHOW',
] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

@Entity('campaign_members')
export class CampaignMember {
  @id() id: string;
  @Column({ type: 'uuid' }) tenantId: string;
  @Column({ type: 'uuid' }) campaignId: string;
  @Column({ type: 'uuid' }) leadId: string;
  @Column({ type: 'text' }) status: MemberStatus;
  @ref() updatedBy: string | null;
  @Column({ type: 'timestamptz', default: () => 'now()' }) updatedAt: Date;
}
