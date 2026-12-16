import type {
  DeepPartial,
  EntityManager,
  QueryDeepPartialEntity,
} from 'typeorm';
import { pgError } from '../../../common/errors.js';
import {
  Comment,
  Interaction,
  Lead,
  LeadHistory,
} from '../shared/lead.entities.js';
import {
  imagesOfLead,
  type NoteImage,
} from '../note-images/lead-note-images.queries.js';

/** LEAD-1: the unique index on the phone refused a second lead with it. */
export function isDuplicatePhone(error: unknown): boolean {
  const driver = pgError(error);
  return driver?.code === '23505' && driver.constraint === 'leads_phone_key';
}

export function insertLead(
  db: EntityManager,
  values: DeepPartial<Lead>,
): Promise<Lead> {
  const leads = db.getRepository(Lead);
  return leads.save(leads.create(values));
}

/** CMP-4: a lead the public form writes, with the id it was given. */
export async function insertLeadRow(
  db: EntityManager,
  values: QueryDeepPartialEntity<Lead>,
): Promise<void> {
  await db.getRepository(Lead).insert(values);
}

export async function insertInteraction(
  db: EntityManager,
  values: QueryDeepPartialEntity<Interaction>,
): Promise<void> {
  await db.getRepository(Interaction).insert(values);
}

/** CMP-4: the lead of the GA that has this phone, if any. */
export function leadByPhone(
  db: EntityManager,
  tenantId: string,
  phone: string,
): Promise<Lead | null> {
  return db.getRepository(Lead).findOneBy({ tenantId, phone });
}

/** LEAD-25: the assignee opened the lead, without moving updatedAt. */
export async function markSeen(
  db: EntityManager,
  leadId: string,
  tenantId: string,
): Promise<void> {
  await db.query(
    `UPDATE leads SET assignee_viewed_at = now(),
              assignee_seen_at = coalesce(assignee_seen_at, now())
            WHERE id = $1 AND tenant_id = $2`,
    [leadId, tenantId],
  );
}

/** The lead page: notes and contacts, oldest first. */
export async function leadInteractions(
  db: EntityManager,
  owned: { tenantId: string; leadId: string },
): Promise<NoteWithImages[]> {
  const notes = await db.getRepository(Interaction).find({
    where: owned,
    order: { occurredAt: 'ASC', id: 'ASC' },
  });
  // Decided 17/12/2026: each note with its images
  const images = await imagesOfLead(db, owned);
  return notes.map((note) =>
    Object.assign(note, { images: images.get(note.id) ?? [] }),
  );
}

export type NoteWithImages = Interaction & { images: NoteImage[] };

/** The lead page: comments, oldest first. */
export function leadComments(
  db: EntityManager,
  owned: { tenantId: string; leadId: string },
): Promise<Comment[]> {
  return db.getRepository(Comment).find({
    where: owned,
    order: { createdAt: 'ASC', id: 'ASC' },
  });
}

/** LEAD-20: the lead's history, newest first. */
export function leadHistory(
  db: EntityManager,
  owned: { tenantId: string; leadId: string },
): Promise<LeadHistory[]> {
  return db.getRepository(LeadHistory).find({
    where: owned,
    order: { changedAt: 'DESC', id: 'DESC' },
  });
}
