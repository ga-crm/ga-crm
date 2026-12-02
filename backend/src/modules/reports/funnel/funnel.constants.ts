/** R3: what the funnel rows are. */
export const FUNNEL_GROUPS = ['source', 'campaign', 'phoneSource'] as const;
export type FunnelGroup = (typeof FUNNEL_GROUPS)[number];
