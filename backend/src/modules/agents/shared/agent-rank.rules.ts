import { AGENT_RANKS, type AgentRank } from './agent.constants.js';

/**
 * Decided 16/12/2026 (owner): the levels of the agent tree. SUM is the GA director, who alone heads
 * the tree; decided 17/12/2026, AD, the Admin's own level, comes next; then BM, then UM, then the
 * agents who sell: FC, and SA, which Success names apart but which the app and the tree treat as FC
 * (replacing the order SUM > BM > UM > SA > FC of 26/11/2026).
 */
const LEVEL: Readonly<Record<AgentRank, number>> = {
  SUM: 5,
  AD: 4,
  BM: 3,
  UM: 2,
  SA: 1,
  FC: 1,
};

/**
 * Decided 16/12/2026 (owner): a direct manager ranks above the agent (AGT-5). A level may be
 * skipped (a UM right under the SUM); an agent never sits under someone of their own level.
 */
export const outranks = (manager: AgentRank, agent: AgentRank): boolean =>
  LEVEL[manager] > LEVEL[agent];

/** The ranks that may manage an agent of this rank. */
export const ranksAbove = (rank: AgentRank): AgentRank[] =>
  AGENT_RANKS.filter((other) => outranks(other, rank));

/** Decided 16/12/2026 (owner): the GA director is the SUM of the GA. */
export const DIRECTOR_RANK: AgentRank = 'SUM';

/** Decided 17/12/2026 (owner): the Admin's level, right under the director. */
export const ADMIN_RANK: AgentRank = 'AD';
