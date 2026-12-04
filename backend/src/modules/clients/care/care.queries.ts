import type { DeepPartial, EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { and, sql } from '../../../core/persistence/fragment.js';
import { Comment, Interaction } from '../../leads/leads.api.js';
import type { Client } from '../shared/client.entities.js';
import { RecordChange } from '../shared/client.entities.js';
import {
  clientQuery,
  clientsSeen,
  clientWithId,
} from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';

/** These clients of the GA, seen or not. */
export function clientsWithIds(
  db: EntityManager,
  scope: Scope,
  ids: readonly string[],
): Promise<Client[]> {
  return clientQuery(db, scope, sql`c.id = ANY(${ids}::uuid[])`).getMany();
}

/** FAM-5: which of these clients the person may open (CUS-5). */
export function seenClientIds(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  ids: readonly string[],
): Promise<Client[]> {
  return clientQuery(
    db,
    scope,
    and(sql`c.id = ANY(${ids}::uuid[])`, clientsSeen(reach)),
  )
    .select(['c.id'])
    .getMany();
}

/** CMT-5: the client and who owns it, if this reach sees it. */
export function seenClientOwners(
  db: EntityManager,
  scope: Scope,
  reach: Reach,
  clientId: string,
): Promise<Client | null> {
  return clientQuery(db, scope, and(clientWithId(clientId), clientsSeen(reach)))
    .select(['c.id', 'c.ownerAgentCodes'])
    .getOne();
}

/** NOTE-1: notes and contacts in one timeline, newest first. */
export function clientNotes(
  db: EntityManager,
  scope: Scope,
  clientId: string,
): Promise<Interaction[]> {
  return db.getRepository(Interaction).find({
    where: { tenantId: scope.tenantId, clientId },
    order: { occurredAt: 'DESC', id: 'DESC' },
  });
}

/** CMT-5: comments on the client, oldest first like on a lead (CMT-1). */
export function clientComments(
  db: EntityManager,
  scope: Scope,
  clientId: string,
): Promise<Comment[]> {
  return db.getRepository(Comment).find({
    where: { tenantId: scope.tenantId, clientId },
    order: { createdAt: 'ASC', id: 'ASC' },
  });
}

/**
 * CUS-15 "Lịch sử": field changes of the client and of the policies this person sees (CUS-8),
 * from files (IMP-21) and by hand (section 18.5), newest first, at most 200.
 */
export function clientHistory(
  db: EntityManager,
  scope: Scope,
  clientId: string,
  policies: readonly { policyNo: string }[],
): Promise<RecordChange[]> {
  const policyNos = policies.map((policy) => policy.policyNo);
  return db
    .getRepository(RecordChange)
    .createQueryBuilder('change')
    .where('change.tenantId = :tenantId', { tenantId: scope.tenantId })
    .andWhere(
      `((change.entity = 'client' AND change.entityKey = :clientId)
          OR (change.entity = 'policy' AND change.entityKey = ANY(:policyNos))
          OR (change.entity = 'policy_product' AND split_part(change.entity_key, '/', 1) = ANY(:policyNos)))`,
      // IMP-21: a product line is keyed "policyNo/productCode/insuredClientId"
      { clientId, policyNos },
    )
    .orderBy('change.changedAt', 'DESC')
    .addOrderBy('change.id', 'DESC')
    .limit(200)
    .getMany();
}

/** NOTE-1, NOTE-2: a note or a recorded contact. */
export function saveInteraction(
  db: EntityManager,
  values: DeepPartial<Interaction>,
): Promise<Interaction> {
  const interactions = db.getRepository(Interaction);
  return interactions.save(interactions.create(values));
}

/** CMT-5: a comment on the client. */
export function saveComment(
  db: EntityManager,
  values: DeepPartial<Comment>,
): Promise<Comment> {
  const comments = db.getRepository(Comment);
  return comments.save(comments.create(values));
}
