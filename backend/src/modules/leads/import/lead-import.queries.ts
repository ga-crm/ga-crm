import { In } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { insertRows, updateRows } from '../../../core/persistence/upsert.js';
import { Interaction, Lead, LeadHistory } from '../shared/lead.entities.js';

/**
 * What the file's updates are compared with: the links its texts may change, and the agent a file
 * note on an unmoved lead belongs to (NOTE-7).
 */
export async function storedLeads(
  db: EntityManager,
  tenantId: string,
  ids: string[],
): Promise<Lead[]> {
  return ids.length === 0
    ? []
    : db.getRepository(Lead).find({
        select: {
          id: true,
          province: true,
          provinceCode: true,
          wardCode: true,
          productInterest: true,
          productCode: true,
          assignedAgentCode: true,
        },
        where: { tenantId, id: In(ids) },
      });
}

/** The leads of the GA that have these phones, live or not. */
export function leadsWithPhones(
  db: EntityManager,
  scope: Scope,
  phones: string[],
): Promise<Lead[]> {
  return db
    .getRepository(Lead)
    .createQueryBuilder('lead')
    .where('lead.tenantId = :tenantId AND lead.phone = ANY(:phones)', {
      tenantId: scope.tenantId,
      phones,
    })
    .getMany();
}

/** Section 12.4: the new leads and the changes to known ones, a chunk per statement. */
export async function writeLeads(
  db: EntityManager,
  tenantId: string,
  inserts: Record<string, unknown>[],
  updates: Record<string, unknown>[],
): Promise<void> {
  await insertRows(db, Lead, inserts);
  await updateRows(db, Lead, tenantId, 'id', updates);
}

export async function insertHistoryRows(
  db: EntityManager,
  rows: Partial<LeadHistory>[],
): Promise<void> {
  await insertRows(db, LeadHistory, rows);
}

export async function insertNoteRows(
  db: EntityManager,
  rows: Partial<Interaction>[],
): Promise<void> {
  await insertRows(db, Interaction, rows);
}
