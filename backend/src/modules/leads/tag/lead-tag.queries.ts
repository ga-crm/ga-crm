import type { SelectQueryBuilder } from 'typeorm';
import type { Lead } from '../shared/lead.entities.js';

/** The leads of a query, the ones worked on last first. */
export function latestLeads(
  builder: SelectQueryBuilder<Lead>,
  limit: number,
): Promise<Lead[]> {
  return builder
    .orderBy('lead.updatedAt', 'DESC')
    .addOrderBy('lead.id', 'ASC')
    .take(limit)
    .getMany();
}

/** The leads with these ids among those a query finds. */
export function leadsWithIds(
  builder: SelectQueryBuilder<Lead>,
  ids: readonly string[],
): Promise<Lead[]> {
  return builder.andWhere('lead.id = ANY(:ids)', { ids: [...ids] }).getMany();
}
