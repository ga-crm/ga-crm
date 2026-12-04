import type { EntityManager } from 'typeorm';
import { escapeLike } from '../../../common/pagination.js';
import { Campaign } from './campaign.entities.js';

/** A campaign of the GA, locked for a change when asked. */
export function campaignById(
  db: EntityManager,
  tenantId: string,
  id: string,
  lock = false,
): Promise<Campaign | null> {
  const query = db
    .getRepository(Campaign)
    .createQueryBuilder('campaign')
    .where('campaign.tenantId = :tenantId AND campaign.id = :id', {
      tenantId,
      id,
    });
  if (lock) query.setLock('pessimistic_write');
  return query.getOne();
}

/** Section 16.9: one page of the GA's campaigns, newest first, and how many match. */
export function listCampaigns(
  db: EntityManager,
  tenantId: string,
  filter: {
    q?: string;
    type?: string;
    status?: string;
    page: number;
    pageSize: number;
  },
): Promise<[Campaign[], number]> {
  const builder = db
    .getRepository(Campaign)
    .createQueryBuilder('campaign')
    .where('campaign.tenantId = :tenantId', { tenantId });
  const q = filter.q?.trim();
  if (q)
    builder.andWhere("campaign.name ILIKE :q ESCAPE '\\'", {
      q: `%${escapeLike(q)}%`,
    });
  if (filter.type)
    builder.andWhere('campaign.type = :type', { type: filter.type });
  if (filter.status)
    builder.andWhere('campaign.status = :status', {
      status: filter.status,
    });
  // UUID v7 ids follow creation time
  return builder
    .orderBy('campaign.id', 'DESC')
    .skip((filter.page - 1) * filter.pageSize)
    .take(filter.pageSize)
    .getManyAndCount();
}

export function insertCampaign(
  db: EntityManager,
  values: Partial<Campaign>,
): Promise<Campaign> {
  const campaigns = db.getRepository(Campaign);
  return campaigns.save(campaigns.create(values));
}

export async function updateCampaign(
  db: EntityManager,
  tenantId: string,
  id: string,
  set: Partial<Campaign>,
): Promise<void> {
  await db.getRepository(Campaign).update({ id, tenantId }, set);
}

export async function deleteCampaign(
  db: EntityManager,
  tenantId: string,
  id: string,
): Promise<void> {
  await db.getRepository(Campaign).delete({ id, tenantId });
}
