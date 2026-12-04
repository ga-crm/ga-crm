import type { DeepPartial, EntityManager, Repository } from 'typeorm';
import { Role } from '../../../common/rbac.js';
import type { Scope } from '../../../common/rbac.js';
import { User, UserStatus } from './user.entities.js';

type UserCriteria = Parameters<Repository<User>['update']>[0];
type UserFields = Parameters<Repository<User>['update']>[1];

/** TEN-3: a record of another tenant behaves exactly like a missing one (row-level security). */
export function findUser(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<User | null> {
  return db.getRepository(User).findOneBy({ id, tenantId: scope.tenantId });
}

export async function createUser(
  db: EntityManager,
  fields: DeepPartial<User>,
): Promise<User> {
  const users = db.getRepository(User);
  return users.save(users.create(fields));
}

export async function updateUser(
  db: EntityManager,
  criteria: UserCriteria,
  fields: UserFields,
): Promise<void> {
  await db.getRepository(User).update(criteria, fields);
}

export async function deleteUser(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<void> {
  await db.getRepository(User).delete({ id, tenantId: scope.tenantId });
}

/** ROLE-5: the active GA_HEADs other than this user. */
export async function countOtherActiveHeads(
  db: EntityManager,
  scope: Scope,
  userId: string,
): Promise<number> {
  const [row] = (await db.query(
    `SELECT count(*)::int AS others FROM users
        WHERE tenant_id = $1 AND id <> $2 AND $3 = ANY(roles) AND status = $4`,
    [scope.tenantId, userId, Role.GAD, UserStatus.Active],
  )) as { others: number }[];
  return row.others;
}
