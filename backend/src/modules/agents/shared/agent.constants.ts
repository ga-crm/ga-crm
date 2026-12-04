/** AGT-1 */
export const AGENT_RANKS = ['SUM', 'BM', 'UM', 'SA', 'FC'] as const;
export type AgentRank = (typeof AGENT_RANKS)[number];

export const AGENT_STATUSES = ['Đang hoạt động', 'Ngưng hoạt động'] as const;
export type AgentStatus = (typeof AGENT_STATUSES)[number];

/** AGT-7: an agent who stopped working ("Ngưng hoạt động"). */
export const STOPPED_AGENT_STATUS = AGENT_STATUSES[1];
