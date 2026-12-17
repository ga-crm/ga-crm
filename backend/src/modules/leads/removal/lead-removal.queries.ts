import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { Lead } from '../shared/lead.entities.js';
import { updateLead } from '../shared/lead.queries.js';

/**
 * PDP-6: what counts as personal on a lead, its history and its notes. The application and policy
 * numbers go too: like the client code, they point straight back at the person in Success data.
 */
const PERSONAL_COLUMNS = [
  'email',
  'dob',
  'age',
  'extra_info',
  'description',
  // Free text from a GA's file, as personal as a note (25/11/2026)
  'follow_up_10d',
  'follow_up_15d',
  'follow_up_20d',
  'handling_note',
  'cdyt_stats',
  'cdyt_profile',
  // The street address and commune point at the person; the province stays for statistics
  'address_line',
  'ward_code',
  'ref_link',
  'application_no',
  'policy_no',
] as const;
const PERSONAL_HISTORY = [
  'fullName',
  'phone',
  'email',
  'dob',
  'age',
  'extraInfo',
  // History written before the advice note merged into the description (17/12/2026)
  'progressNote',
  'description',
  'refLink',
  'addressLine',
  'ward',
  'applicationNo',
  'policyNo',
  // LEAD-32: the linked client, named in the history (decided 25/11/2026)
  'client',
  // The merged lead's number and name (LEAD-41), and note texts before an edit or delete (NOTE-4)
  'merge',
  'noteEdited',
  'noteDeleted',
];

/** LEAD-40: into the bin. `mergedInto` when it was merged into another lead (LEAD-41). */
export async function softDeleteLead(
  db: EntityManager,
  lead: Lead,
  deletedBy: string,
  reason: string,
  now: Date,
  mergedInto?: string,
): Promise<void> {
  await updateLead(
    db,
    { id: lead.id, tenantId: lead.tenantId },
    {
      deletedAt: now,
      deletedBy,
      deleteReason: reason,
      deletedPhone: lead.phone,
      // Frees the number for a new lead while this one waits in the bin
      phone: `deleted:${lead.id}`,
      ...(mergedInto && { mergedInto }),
    },
  );
}

/**
 * PDP-6: personal fields, note and comment texts are erased for good; stage, dates, source,
 * campaign and agent stay so the statistics still add up. Task titles are erased by the caller.
 */
export async function eraseLead(
  db: EntityManager,
  lead: Lead,
  now: Date,
): Promise<void> {
  const owned = [lead.tenantId, lead.id];
  await db.query(
    `UPDATE leads SET full_name = '', name_norm = '', phone = $3, erased_at = $4, updated_at = $4,
         ${PERSONAL_COLUMNS.map((column) => `${column} = NULL`).join(', ')},
         client_id = NULL, link_status = NULL, linked_by = NULL, linked_at = NULL
       WHERE tenant_id = $1 AND id = $2`,
    [...owned, `erased:${lead.id}`, now],
  );
  await db.query(
    `UPDATE interactions SET note = '', outcome = NULL WHERE tenant_id = $1 AND lead_id = $2`,
    owned,
  );
  await db.query(
    `UPDATE comments SET body = '', mentions = NULL WHERE tenant_id = $1 AND lead_id = $2`,
    owned,
  );
  await db.query(
    `UPDATE lead_history SET old_value = NULL, new_value = NULL, note = NULL
        WHERE tenant_id = $1 AND lead_id = $2 AND field = ANY($3::text[])`,
    [...owned, PERSONAL_HISTORY],
  );
  // Notes written while changing stage are free text too; the change itself stays for statistics
  await db.query(
    `UPDATE lead_history SET note = NULL WHERE tenant_id = $1 AND lead_id = $2`,
    owned,
  );
}

/** PDP-6: a lead merged into another left its number and name on that lead's merge row. */
export async function eraseMergeRow(
  db: EntityManager,
  lead: Lead,
): Promise<void> {
  await db.query(
    `UPDATE lead_history SET old_value = NULL, note = NULL
          WHERE tenant_id = $1 AND lead_id = $2 AND field = 'merge' AND old_value = $3`,
    [lead.tenantId, lead.mergedInto, lead.deletedPhone ?? lead.phone],
  );
}

/** LEAD-40: a lead in the bin, locked for its restore. */
export function deletedLead(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<Lead | null> {
  return db
    .getRepository(Lead)
    .createQueryBuilder('lead')
    .where(
      'lead.tenantId = :tenantId AND lead.id = :id AND lead.deletedAt IS NOT NULL',
      { tenantId: scope.tenantId, id },
    )
    .setLock('pessimistic_write')
    .getOne();
}

/** LEAD-1: how many leads of the GA carry this number. */
export async function phoneCount(
  db: EntityManager,
  scope: Scope,
  phone: string | null,
): Promise<number> {
  const [taken] = await rowsOf<{ n: number }>(
    db,
    `SELECT count(*)::int AS n FROM leads WHERE tenant_id = $1 AND phone = $2`,
    [scope.tenantId, phone],
  );
  return taken.n;
}

/** LEAD-40: the bin since `since`, newest first, a page at a time. */
export function binPage(
  db: EntityManager,
  scope: Scope,
  since: Date,
  page: number,
  pageSize: number,
): Promise<[Lead[], number]> {
  return db
    .getRepository(Lead)
    .createQueryBuilder('lead')
    .where('lead.tenantId = :tenantId AND lead.deletedAt >= :since', {
      tenantId: scope.tenantId,
      since,
    })
    .orderBy('lead.deletedAt', 'DESC')
    .addOrderBy('lead.id', 'DESC')
    .skip((page - 1) * pageSize)
    .take(pageSize)
    .getManyAndCount();
}

/** LEAD-41: `move` is [tenant, merged lead, kept lead]; its notes (with their images), comments and history move. */
export async function moveLeadRecords(
  db: EntityManager,
  move: string[],
): Promise<void> {
  for (const table of [
    'interactions',
    'lead_note_images',
    'comments',
    'lead_history',
  ])
    await db.query(
      `UPDATE ${table} SET lead_id = $3 WHERE tenant_id = $1 AND lead_id = $2`,
      move,
    );
}

/** LEAD-40: leads deleted before `before`, gone for good with everything on them (ON DELETE CASCADE). */
export function purgeLeads(
  db: EntityManager,
  scope: Scope,
  before: Date,
): Promise<{ id: string }[]> {
  return rowsOf<{ id: string }>(
    db,
    `DELETE FROM leads WHERE tenant_id = $1 AND deleted_at < $2 RETURNING id`,
    [scope.tenantId, before],
  );
}
