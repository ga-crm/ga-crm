import type {
  DeepPartial,
  EntityManager,
  QueryDeepPartialEntity,
} from 'typeorm';
import { pgError } from '../../../common/errors.js';
import type { Scope } from '../../../common/rbac.js';
import { rowsOf } from '../../../core/persistence/sql.js';
import { LeadOption } from '../shared/lead.entities.js';
import type { LeadOptionKind } from '../shared/lead.entities.js';

/** The lead column each list feeds. */
const LEAD_COLUMN: Record<LeadOptionKind, string> = {
  interest: 'interest',
  care_status: 'care_status',
  source: 'source',
  phone_source: 'phone_source',
  lost_reason: 'lost_reason',
};

/** OPT-4: the unique index refused a second value with the same code or label. */
export const isDuplicateOption = (error: unknown) =>
  pgError(error)?.code === '23505';

/** OPT-9: the whole catalogue of the GA, list by list in its order. */
export function catalogue(
  db: EntityManager,
  scope: Scope,
): Promise<LeadOption[]> {
  return db.getRepository(LeadOption).find({
    where: { tenantId: scope.tenantId },
    order: { kind: 'ASC', sortOrder: 'ASC', id: 'ASC' },
  });
}

/** OPT-2: the sources the GA's leads already carry. */
export async function usedSources(
  db: EntityManager,
  scope: Scope,
): Promise<string[]> {
  return (
    await rowsOf<{ source: string }>(
      db,
      `SELECT DISTINCT source FROM leads WHERE tenant_id = $1`,
      [scope.tenantId],
    )
  ).map((row) => row.source);
}

/** Another request may create the same values at the same moment, so a taken one is skipped. */
export async function insertOptionsOnce(
  db: EntityManager,
  values: QueryDeepPartialEntity<LeadOption>[],
): Promise<void> {
  await db
    .createQueryBuilder()
    .insert()
    .into(LeadOption)
    .values(values)
    .orIgnore()
    .execute();
}

/** The last position in one list. */
export async function lastSortOrder(
  db: EntityManager,
  scope: Scope,
  kind: LeadOptionKind,
): Promise<number | null> {
  const [last] = await rowsOf<{ max: number | null }>(
    db,
    `SELECT max(sort_order) AS max FROM lead_options WHERE tenant_id = $1 AND kind = $2`,
    [scope.tenantId, kind],
  );
  return last?.max ?? null;
}

/** OPT-4: the labels of one list, without case or marks. */
export async function labelNorms(
  db: EntityManager,
  scope: Scope,
  kind: LeadOptionKind,
): Promise<string[]> {
  return (
    await rowsOf<{ label_norm: string }>(
      db,
      `SELECT label_norm FROM lead_options WHERE tenant_id = $1 AND kind = $2`,
      [scope.tenantId, kind],
    )
  ).map((row) => row.label_norm);
}

export function saveOption(
  db: EntityManager,
  values: DeepPartial<LeadOption>,
): Promise<LeadOption> {
  const repo = db.getRepository(LeadOption);
  return repo.save(repo.create(values));
}

export function saveOptions(
  db: EntityManager,
  values: DeepPartial<LeadOption>[],
): Promise<LeadOption[]> {
  const repo = db.getRepository(LeadOption);
  return repo.save(values.map((item) => repo.create(item)));
}

export async function updateOption(
  db: EntityManager,
  id: string,
  values: QueryDeepPartialEntity<LeadOption>,
): Promise<void> {
  await db.getRepository(LeadOption).update({ id }, values);
}

export async function deleteOption(
  db: EntityManager,
  scope: Scope,
  id: string,
): Promise<void> {
  await db.getRepository(LeadOption).delete({ id, tenantId: scope.tenantId });
}

/** OPT-5: whether a lead carries this value in the column its list feeds. */
export async function optionInUse(
  db: EntityManager,
  scope: Scope,
  option: Pick<LeadOption, 'kind' | 'code'>,
): Promise<boolean> {
  const [used] = await rowsOf<{ used: boolean }>(
    db,
    `SELECT EXISTS (SELECT 1 FROM leads WHERE tenant_id = $1 AND ${LEAD_COLUMN[option.kind]} = $2) AS used`,
    [scope.tenantId, option.code],
  );
  return used.used;
}

/** OPT-8: whether the list has this code and shows it. */
export function isShown(
  db: EntityManager,
  scope: Scope,
  kind: LeadOptionKind,
  code: string,
): Promise<boolean> {
  return db.getRepository(LeadOption).existsBy({
    tenantId: scope.tenantId,
    kind,
    code,
    active: true,
  });
}

export function findOption(
  db: EntityManager,
  where: {
    tenantId: string;
    id?: string;
    kind?: LeadOptionKind;
    code?: string;
  },
): Promise<LeadOption | null> {
  return db.getRepository(LeadOption).findOneBy(where);
}

/** OPT-3: the GA's sources, shown or hidden. */
export function sourceOptions(
  db: EntityManager,
  scope: Scope,
): Promise<LeadOption[]> {
  return db.getRepository(LeadOption).findBy({
    tenantId: scope.tenantId,
    kind: 'source',
  });
}
