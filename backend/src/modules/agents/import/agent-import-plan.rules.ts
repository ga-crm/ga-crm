import type { AgentRank, AgentStatus } from '../shared/agent.constants.js';
import {
  collectRanks,
  keptRank,
  rankProblem,
  type RankBook,
} from './agent-import-ranks.rules.js';
import { buildTree } from '../tree/agent-tree.rules.js';

/**
 * One 01_Agents row after its cells were checked (section 19.2). The imports module reads the
 * cells and the plan below takes the result, so the type lives with the plan.
 */
export interface ParsedAgentRow {
  agentCode: string;
  name: string;
  rank: AgentRank;
  managerCode: string | null;
  managerName?: string;
  managerRank?: AgentRank;
  status: string;
  /** Only columns the file has appear here, so a missing column never erases data (IMP-5). */
  gender?: string | null;
  dob?: string | null;
  phone?: string | null;
  startDate: string;
  endDate?: string | null;
  officeCode?: string | null;
}

export interface ExistingAgent {
  agentCode: string;
  name: string;
  rank: AgentRank;
  status: AgentStatus;
  managerCode?: string;
  managerFixed?: boolean;
  gender?: string;
  dob?: string;
  phone?: string;
  startDate?: string;
  endDate?: string;
  officeCode?: string;
  /** Decided 09/12/2026: removed from the tree; a file never brings them back. */
  removed?: boolean;
}

export interface UploaderScope {
  /** `imports.agent_tree`: may create any agent and set managers (AGT-4). */
  canEditTree: boolean;
  agentCode?: string;
  /** The uploader's own branch, computed on the server (SCOPE-2). */
  downline: ReadonlySet<string>;
  /**
   * Decided 09/12/2026 (owner): the GA director's agent, who alone heads the tree. An agent on the
   * tree keeps their manager when a row leaves it empty; without a director on the tree, nothing changes.
   */
  directorCode?: string | null;
}

/**
 * IMP-9: one finding on a file row, as the imports module stores it. The plans of leads and clients
 * declare the same shape.
 */
export interface PlanIssue {
  row: number;
  column?: string;
  code: string;
  key: string;
  severity: 'error' | 'warning' | 'skipped';
}

export interface AgentChange {
  field: string;
  oldValue: string | null;
  newValue: string | null;
}

export interface AgentWrite {
  code: string;
  isNew: boolean;
  values: Partial<ExistingAgent>;
  cleared: string[];
  changes: AgentChange[];
}

export interface AgentPlan {
  writes: AgentWrite[];
  /** Every agent the file mentions, changed or not. */
  seen: string[];
  issues: PlanIssue[];
  counts: {
    inserted: number;
    updated: number;
    rejected: number;
    skipped: number;
    warnings: number;
    managersCreated: number;
  };
}

const COPIED_FIELDS = [
  'name',
  'rank',
  'status',
  'startDate',
  'gender',
  'dob',
  'phone',
  'endDate',
  'officeCode',
] as const;

/** What one plan collects as it reads the rows. */
interface PlanState {
  issues: PlanIssue[];
  writes: AgentWrite[];
  seen: Set<string>;
  accepted: Set<string>;
  rowOf: Map<string, number>;
  finalManager: Map<string, string | undefined>;
  /** Decided 16/12/2026: the ranks the file leaves, to keep the tree in order. */
  ranks: RankBook;
  /** Agents whose first row was refused for its rank, so a later row of theirs is a duplicate. */
  refused: Set<string>;
  counts: AgentPlan['counts'];
}

/**
 * Sections 15.2 and 22.2, as a pure function: what these rows would do to this tree. Validation runs
 * it for the preview, and commit runs it again on fresh data inside the transaction.
 */
export function planAgents(
  rows: readonly { rowNo: number; data: ParsedAgentRow }[],
  existing: ReadonlyMap<string, ExistingAgent>,
  scope: UploaderScope,
): AgentPlan {
  const state: PlanState = {
    issues: [],
    writes: [],
    seen: new Set<string>(),
    accepted: new Set<string>(),
    rowOf: new Map<string, number>(),
    finalManager: new Map<string, string | undefined>(),
    ranks: { rankOf: new Map(), reportsOf: new Map(), namedManager: new Map() },
    refused: new Set<string>(),
    counts: {
      inserted: 0,
      updated: 0,
      rejected: 0,
      skipped: 0,
      warnings: 0,
      managersCreated: 0,
    },
  };

  const sorted = [...rows].sort((a, b) => a.rowNo - b.rowNo);
  collectRanks(state.ranks, sorted, existing, scope);
  for (const { rowNo, data } of sorted)
    planRow(state, rowNo, data, existing, scope);

  // AGT-4: a manager that only appears in the Manager column is created from that reference
  if (scope.canEditTree) addReferencedManagers(state, rows, existing);

  // AGT-3: report what the rebuild will split off, while it can still be fixed in the file
  warnCycles(state, existing);

  const { writes, seen, issues, counts } = state;
  return { writes, seen: [...seen], issues, counts };
}

function reject(
  state: PlanState,
  row: number,
  key: string,
  code: string,
  column?: string,
) {
  state.issues.push({ row, key, code, column, severity: 'error' });
  state.counts.rejected++;
}

function warn(
  state: PlanState,
  row: number,
  key: string,
  code: string,
  column?: string,
) {
  state.issues.push({ row, key, code, column, severity: 'warning' });
  state.counts.warnings++;
}

/** One row of the file: refused, or what it changes on its agent. */
function planRow(
  state: PlanState,
  rowNo: number,
  row: ParsedAgentRow,
  existing: ReadonlyMap<string, ExistingAgent>,
  scope: UploaderScope,
): void {
  const { accepted, seen, rowOf, finalManager, counts, writes } = state;
  const code = row.agentCode;
  // IMP-9
  if (accepted.has(code) || state.refused.has(code)) {
    reject(state, rowNo, code, 'duplicate_key');
    return;
  }
  const current = existing.get(code);
  // Decided 09/12/2026 (owner): an agent removed from the tree is not created again from a file;
  // their customers went to the GA director
  if (current?.removed) {
    warn(state, rowNo, code, 'agent_removed', 'Mã đại lý');
    counts.skipped++;
    return;
  }
  if (!scope.canEditTree) {
    // AGT-4: an agent's own row may be created once; anything else must already be in their branch
    const own = code === scope.agentCode;
    if (current ? !own && !scope.downline.has(code) : !own) {
      reject(state, rowNo, code, 'out_of_scope');
      return;
    }
  }
  const issuesBefore = state.issues.length;
  // Decided 16-17/12/2026 (owner): the director stays SUM and an Admin AD whatever a file says
  const kept = keptRank(row, scope, current);
  const data = kept ? { ...row, rank: kept.rank } : row;
  if (kept) warn(state, rowNo, code, kept.warning, 'Tư vấn tài chính');
  // Decided 09/12/2026 (owner): the tree is multi-level under the GA director, who alone heads it,
  // so an agent on the tree keeps their manager when the row leaves it empty. A new agent without
  // one still starts at the top until the owner decides (open question M)
  const mayHead = !scope.directorCode || code === scope.directorCode;
  let managerCode = data.managerCode ?? undefined;
  if (!managerCode && !mayHead && current?.managerCode) {
    warn(state, rowNo, code, 'manager_missing_kept', 'Quản lý');
    managerCode = current.managerCode;
  } else if (managerCode && existing.get(managerCode)?.removed) {
    // Decided 09/12/2026: nobody goes back under a removed agent; their team moved up the tree
    warn(state, rowNo, code, 'manager_removed', 'Quản lý');
    managerCode = current?.managerCode;
  } else if (current && managerCode !== current.managerCode) {
    if (current.managerFixed) {
      // AGT-5
      warn(state, rowNo, code, 'manager_fixed_kept', 'Quản lý');
      managerCode = current.managerCode;
    } else if (!scope.canEditTree) {
      warn(state, rowNo, code, 'manager_change_ignored', 'Quản lý');
      managerCode = current.managerCode;
    }
  }
  // Decided 16/12/2026 (owner): a row that would put someone under their own level is refused
  const outOfOrder = rankProblem(state.ranks, code, data.rank, managerCode);
  if (outOfOrder) {
    // The row's warnings no longer apply once it is refused
    const dropped = state.issues.splice(issuesBefore);
    counts.warnings -= dropped.filter((i) => i.severity === 'warning').length;
    state.refused.add(code);
    reject(state, rowNo, code, outOfOrder.code, outOfOrder.column);
    return;
  }
  accepted.add(code);
  seen.add(code);
  rowOf.set(code, rowNo);
  finalManager.set(code, managerCode);

  const values: Partial<ExistingAgent> = {};
  const cleared: string[] = [];
  const changes: AgentChange[] = [];
  const compare = (field: string, next: string | null | undefined) => {
    if (next === undefined) return; // IMP-5: the file has no such column
    const before =
      (current?.[field as keyof ExistingAgent] as string | undefined) ?? null;
    if ((next ?? null) === before) return;
    if (next === null) cleared.push(field);
    else (values as Record<string, unknown>)[field] = next;
    changes.push({ field, oldValue: before, newValue: next });
  };
  for (const field of COPIED_FIELDS) compare(field, data[field]);
  compare('managerCode', managerCode ?? null);

  if (!current) {
    counts.inserted++;
    writes.push({ code, isNew: true, values, cleared: [], changes: [] });
  } else if (changes.length > 0) {
    counts.updated++;
    writes.push({ code, isNew: false, values, cleared, changes });
  } else {
    counts.skipped++;
  }
}

/** AGT-4: a manager named only in the Manager column of an accepted row. */
function addReferencedManagers(
  state: PlanState,
  rows: readonly { rowNo: number; data: ParsedAgentRow }[],
  existing: ReadonlyMap<string, ExistingAgent>,
): void {
  const { accepted, seen, finalManager, counts, writes } = state;
  for (const { data } of rows) {
    const code = data.managerCode;
    if (!code || !accepted.has(data.agentCode)) continue;
    if (existing.has(code) || accepted.has(code) || seen.has(code)) continue;
    seen.add(code);
    finalManager.set(code, undefined);
    counts.inserted++;
    counts.managersCreated++;
    writes.push({
      code,
      isNew: true,
      values: {
        name: data.managerName,
        rank: data.managerRank,
        status: 'Đang hoạt động',
      },
      cleared: [],
      changes: [],
    });
  }
}

/** AGT-3: a warning on each row of this file whose agent the rebuild splits off a cycle. */
function warnCycles(
  state: PlanState,
  existing: ReadonlyMap<string, ExistingAgent>,
): void {
  const nodes = new Map<string, string | undefined>();
  for (const agent of existing.values())
    if (!agent.removed) nodes.set(agent.agentCode, agent.managerCode);
  for (const [code, manager] of state.finalManager) nodes.set(code, manager);
  const { cycles } = buildTree(
    [...nodes].map(([agentCode, managerCode]) => ({ agentCode, managerCode })),
  );
  // Only rows of this file: an old cycle elsewhere is not this upload's doing, and naming its agents
  // would show codes outside the uploader's branch
  for (const code of cycles) {
    const row = state.rowOf.get(code);
    if (row !== undefined)
      warn(state, row, code, 'manager_cycle_split', 'Quản lý');
  }
}
