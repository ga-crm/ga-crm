import type { DeepPartial, EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { ClientCareRecord, ClientReferral } from '../shared/client.entities.js';

/** The client's care records, newest first. */
export function careRecordsOf(
  db: EntityManager,
  scope: Scope,
  clientId: string,
): Promise<ClientCareRecord[]> {
  return db.getRepository(ClientCareRecord).find({
    where: { tenantId: scope.tenantId, clientId },
    order: { occurredOn: 'DESC', createdAt: 'DESC' },
  });
}

/** The people the client referred, newest first. */
export function referralsOf(
  db: EntityManager,
  scope: Scope,
  clientId: string,
): Promise<ClientReferral[]> {
  return db.getRepository(ClientReferral).find({
    where: { tenantId: scope.tenantId, clientId },
    order: { referredOn: 'DESC', createdAt: 'DESC' },
  });
}

export function saveCareRecord(
  db: EntityManager,
  values: DeepPartial<ClientCareRecord>,
): Promise<ClientCareRecord> {
  const repo = db.getRepository(ClientCareRecord);
  return repo.save(repo.create(values));
}

export function findCareRecord(
  db: EntityManager,
  scope: Scope,
  clientId: string,
  id: string,
): Promise<ClientCareRecord | null> {
  return db
    .getRepository(ClientCareRecord)
    .findOneBy({ id, clientId, tenantId: scope.tenantId });
}

export async function patchCareRecord(
  db: EntityManager,
  id: string,
  values: Partial<ClientCareRecord>,
): Promise<void> {
  await db.getRepository(ClientCareRecord).update({ id }, values);
}

export async function deleteCareRecord(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<void> {
  await db
    .getRepository(ClientCareRecord)
    .delete({ id, tenantId: scope.tenantId });
}

export function saveReferral(
  db: EntityManager,
  values: DeepPartial<ClientReferral>,
): Promise<ClientReferral> {
  const repo = db.getRepository(ClientReferral);
  return repo.save(repo.create(values));
}

export function findReferral(
  db: EntityManager,
  scope: Scope,
  clientId: string,
  id: string,
): Promise<ClientReferral | null> {
  return db
    .getRepository(ClientReferral)
    .findOneBy({ id, clientId, tenantId: scope.tenantId });
}

export async function patchReferral(
  db: EntityManager,
  id: string,
  values: Partial<ClientReferral>,
): Promise<void> {
  await db.getRepository(ClientReferral).update({ id }, values);
}

export async function deleteReferral(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<void> {
  await db
    .getRepository(ClientReferral)
    .delete({ id, tenantId: scope.tenantId });
}
