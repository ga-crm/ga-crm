import type { DeepPartial, EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { InsuranceProgram } from '../shared/client.entities.js';

/** PRG-3: the GA's programmes in their order. */
export function programsOf(
  db: EntityManager,
  scope: Scope,
): Promise<InsuranceProgram[]> {
  return db.getRepository(InsuranceProgram).find({
    where: { tenantId: scope.tenantId },
    order: { sortOrder: 'ASC', id: 'ASC' },
  });
}

/** PRG-2: adds the defaults, unless another request added them first. */
export async function insertDefaultPrograms(
  db: EntityManager,
  values: DeepPartial<InsuranceProgram>[],
): Promise<void> {
  await db
    .createQueryBuilder()
    .insert()
    .into(InsuranceProgram)
    .values(values)
    .orIgnore()
    .execute();
}

/** PRG-4: the last place in the GA's order. */
export function lastSortOrder(
  db: EntityManager,
  scope: Scope,
): Promise<{ max: number | null }[]> {
  return rowsOf<{ max: number | null }>(
    db,
    `SELECT max(sort_order) AS max FROM insurance_programs WHERE tenant_id = $1`,
    [scope.tenantId],
  );
}

export function saveProgram(
  db: EntityManager,
  values: DeepPartial<InsuranceProgram>,
): Promise<InsuranceProgram> {
  const repo = db.getRepository(InsuranceProgram);
  return repo.save(repo.create(values));
}

export async function updateProgramRow(
  db: EntityManager,
  id: string,
  values: Partial<InsuranceProgram>,
): Promise<void> {
  await db.getRepository(InsuranceProgram).update({ id }, values);
}

export async function deleteProgramRow(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<void> {
  await db
    .getRepository(InsuranceProgram)
    .delete({ id, tenantId: scope.tenantId });
}

export function programById(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<InsuranceProgram | null> {
  return db.getRepository(InsuranceProgram).findOneBy({
    id,
    tenantId: scope.tenantId,
  });
}

/** PRG-5: whether a policy carries the programme. */
export function programUsed(
  db: EntityManager,
  scope: Scope,
  code: string,
): Promise<{ used: boolean }[]> {
  return rowsOf<{ used: boolean }>(
    db,
    `SELECT EXISTS (SELECT 1 FROM policies
                         WHERE tenant_id = $1 AND products @> jsonb_build_array(jsonb_build_object('programCode', $2::text))) AS used`,
    [scope.tenantId, code],
  );
}
