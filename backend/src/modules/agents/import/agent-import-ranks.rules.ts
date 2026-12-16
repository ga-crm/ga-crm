import type { AgentRank } from '../shared/agent.constants.js';
import { DIRECTOR_RANK, outranks } from '../shared/agent-rank.rules.js';
import type {
  ExistingAgent,
  ParsedAgentRow,
  UploaderScope,
} from './agent-import-plan.rules.js';

/**
 * Decided 16/12/2026 (owner): what an agent file's plan knows of ranks, to keep the tree in order
 * (a direct manager ranks above the agent, SUM > BM > UM > FC, SA).
 */
export interface RankBook {
  /** Each agent's rank once the file is written. */
  rankOf: Map<string, AgentRank>;
  /** The agents each agent manages on the tree today. */
  reportsOf: Map<string, string[]>;
  /** The manager each row of the file names, to tell who leaves their manager. */
  namedManager: Map<string, string | null>;
}

/** Whether the uploader may write this row at all (AGT-4), as `planRow` decides it. */
export function mayWrite(
  code: string,
  existing: ReadonlyMap<string, ExistingAgent>,
  scope: UploaderScope,
): boolean {
  const current = existing.get(code);
  if (current?.removed) return false;
  if (scope.canEditTree) return true;
  const own = code === scope.agentCode;
  return current ? own || scope.downline.has(code) : own;
}

/**
 * Decided 16/12/2026: the rank every agent will have once the file is written (the first row of
 * an agent wins, IMP-9), and who manages whom today, so each row can be checked against the rest.
 */
export function collectRanks(
  book: RankBook,
  rows: readonly { rowNo: number; data: ParsedAgentRow }[],
  existing: ReadonlyMap<string, ExistingAgent>,
  scope: UploaderScope,
): void {
  for (const agent of existing.values()) {
    if (agent.removed) continue;
    book.rankOf.set(agent.agentCode, agent.rank);
    if (agent.managerCode)
      book.reportsOf.set(agent.managerCode, [
        ...(book.reportsOf.get(agent.managerCode) ?? []),
        agent.agentCode,
      ]);
  }
  const planned = new Set<string>();
  for (const { data } of rows) {
    const code = data.agentCode;
    if (planned.has(code) || !mayWrite(code, existing, scope)) continue;
    planned.add(code);
    book.namedManager.set(code, data.managerCode);
    book.rankOf.set(
      code,
      code === scope.directorCode ? DIRECTOR_RANK : data.rank,
    );
  }
  // AGT-4: a manager created from the Manager column takes the rank written there
  if (scope.canEditTree)
    for (const { data } of rows)
      if (
        data.managerCode &&
        data.managerRank &&
        !book.rankOf.has(data.managerCode)
      )
        book.rankOf.set(data.managerCode, data.managerRank);
}

/** Decided 16/12/2026 (owner): the GA director stays the SUM of the GA whatever a file says. */
export function directorRank(
  data: ParsedAgentRow,
  scope: UploaderScope,
): ParsedAgentRow {
  if (data.agentCode !== scope.directorCode || data.rank === DIRECTOR_RANK)
    return data;
  return { ...data, rank: DIRECTOR_RANK };
}

/**
 * Decided 16/12/2026 (owner): a manager ranks above the agents under them (SUM > BM > UM > FC, SA).
 * A row is out of order when its manager does not rank above it, or when its new rank does not
 * rank above someone it keeps managing (one whose own row names another manager leaves it).
 */
export function rankProblem(
  book: RankBook,
  code: string,
  rank: AgentRank,
  managerCode: string | undefined,
): { code: string; column: string } | undefined {
  const managerRank = managerCode ? book.rankOf.get(managerCode) : undefined;
  if (managerRank && !outranks(managerRank, rank))
    return { code: 'manager_rank_too_low', column: 'Quản lý' };
  for (const report of book.reportsOf.get(code) ?? []) {
    const named = book.namedManager.get(report);
    if (named && named !== code) continue;
    const reportRank = book.rankOf.get(report);
    if (reportRank && !outranks(rank, reportRank))
      return { code: 'rank_below_reports', column: 'Tư vấn tài chính' };
  }
  return undefined;
}
