import type { EntityManager } from 'typeorm';
import type { AgentPlan } from '../../agents/agents.api.js';
import { importMessage } from '../parsing/import-messages.constants.js';
import type { Planned } from '../planning/import-plan.types.js';
import { BATCH_SIZE } from '../shared/import.constants.js';
import type { Import } from '../shared/import.entities.js';
import type { NewError } from '../shared/import.types.js';
import {
  APPLICATIONS_SHEET,
  CLIENTS_SHEET,
  POLICIES_SHEET,
  PRODUCTS_SHEET,
} from '../templates/success-sheets.data.js';

/** One part of a commit. In a batched write each runs in its own transaction. */
export interface WriteStep {
  /** What the step writes, so a failure can be reported on each row. */
  items: {
    sheet: string;
    key?: string | null;
    rowNo?: number;
    isNew?: boolean;
  }[];
  /** For a step with no rows of its own (the tree, agent links): where a failure is reported. */
  sheet?: string;
  run: (db: EntityManager) => Promise<void>;
}

export interface WriteState {
  cycles: number;
  /** `failedKey(sheet, key)` of every record whose batch failed. */
  failed: Set<string>;
}

export const failedKey = (sheet: string, key: string) => `${sheet}\u0000${key}`;

/** IMP-21: the sheet each kind of field change comes from. */
const CHANGE_SHEETS: Record<string, string> = {
  client: CLIENTS_SHEET.name,
  policy: POLICIES_SHEET.name,
  policy_product: PRODUCTS_SHEET.name,
  application: APPLICATIONS_SHEET.name,
};

/**
 * IMP-21 + open question I: the `failedKey` of the write a field change belongs to. A policy line
 * is keyed `policyNo/productCode/insured`, but it is written with its policy, whose batch holds
 * it under the policy number.
 */
export const changeFailedKey = (change: {
  entity: string;
  entityKey: string;
}) =>
  failedKey(
    CHANGE_SHEETS[change.entity],
    change.entity === 'policy_product'
      ? change.entityKey.split('/')[0]
      : change.entityKey,
  );

/** Open question I: a batched write takes at most BATCH_SIZE records a step; otherwise one step. */
export function chunksOf<T>(items: T[], batched: boolean): T[][] {
  if (!batched || items.length <= BATCH_SIZE) return [items];
  const out: T[][] = [];
  for (let at = 0; at < items.length; at += BATCH_SIZE)
    out.push(items.slice(at, at + BATCH_SIZE));
  return out;
}

/** IMP-10: one error per row of a batch that could not be saved, so the person can send it again. */
export function batchErrors(
  current: Import,
  step: WriteStep,
  rowsByKey: ReadonlyMap<string, number[]>,
): NewError[] {
  const error = (sheet: string, row: number, key: string | null): NewError => ({
    importId: current.id,
    tenantId: current.tenantId,
    sheet,
    row,
    recordKey: key,
    code: 'batch_failed',
    messageVi: importMessage('batch_failed'),
    severity: 'error',
  });
  if (step.items.length === 0) return [error(step.sheet ?? '', 1, null)];
  const seen = new Set<string>();
  return step.items.flatMap((item) => {
    const rows =
      item.rowNo !== undefined
        ? [item.rowNo]
        : (rowsByKey.get(failedKey(item.sheet, item.key ?? '')) ?? [1]);
    return rows
      .filter((row) => {
        const at = `${item.sheet}:${row}:${row === 1 ? item.key : ''}`;
        if (seen.has(at)) return false;
        seen.add(at);
        return true;
      })
      .map((row) => error(item.sheet, row, item.key ?? null));
  });
}

/**
 * The rows of a failed batch are not written. The plan counted them as inserted or updated, so
 * they come off; the counts of the sheet then count them as rejected from their errors.
 */
export function uncount(planned: Planned, step: WriteStep): void {
  for (const item of step.items) {
    const counts = planned.results.get(item.sheet)?.counts;
    if (!counts) continue;
    const order: ('inserted' | 'updated' | 'skipped')[] =
      item.isNew === true
        ? ['inserted']
        : item.isNew === false
          ? ['updated', 'skipped']
          : ['updated', 'inserted', 'skipped'];
    const bucket = order.find((name) => counts[name] > 0);
    if (bucket) counts[bucket]--;
  }
}

/** IMP-21: the agent fields a part of the 01_Agents plan really changed, as `record_changes` rows. */
export function agentChangeRows(
  plan: AgentPlan,
  tenantId: string,
  importId: string,
  userId: string,
  now: Date,
): Record<string, unknown>[] {
  return plan.writes.flatMap((write) =>
    write.changes.map((change) => ({
      tenantId,
      entity: 'agent',
      entityKey: write.code,
      field: change.field,
      oldValue: change.oldValue ?? null,
      newValue: change.newValue ?? null,
      importId,
      changedBy: userId,
      changedAt: now,
    })),
  );
}
