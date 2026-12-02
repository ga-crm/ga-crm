import type {
  DeepPartial,
  EntityManager,
  QueryDeepPartialEntity,
} from 'typeorm';
import { Comment, Interaction } from '../shared/lead.entities.js';

/** A note or recorded contact of the lead. */
export function findInteraction(
  db: EntityManager,
  where: { id: string; tenantId: string; leadId: string },
): Promise<Interaction | null> {
  return db.getRepository(Interaction).findOneBy(where);
}

export function saveInteraction(
  db: EntityManager,
  values: DeepPartial<Interaction>,
): Promise<Interaction> {
  return db
    .getRepository(Interaction)
    .save(db.getRepository(Interaction).create(values));
}

export async function updateInteraction(
  db: EntityManager,
  where: { id: string; tenantId: string },
  values: QueryDeepPartialEntity<Interaction>,
): Promise<void> {
  await db.getRepository(Interaction).update(where, values);
}

export async function deleteInteraction(
  db: EntityManager,
  where: { id: string; tenantId: string },
): Promise<void> {
  await db.getRepository(Interaction).delete(where);
}

export function saveComment(
  db: EntityManager,
  values: DeepPartial<Comment>,
): Promise<Comment> {
  return db
    .getRepository(Comment)
    .save(db.getRepository(Comment).create(values));
}
