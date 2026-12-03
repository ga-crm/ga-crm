/** Additive figures of one row; groups add them up (RPT-1). Rates are worked out on screen. */
export type Metrics = Record<string, number>;

export const addMetrics = (target: Metrics, source: Metrics): Metrics => {
  for (const [key, value] of Object.entries(source))
    target[key] = (target[key] ?? 0) + value;
  return target;
};

export interface TreeAgent {
  agentCode: string;
  name: string;
  rank: string;
  managerCode?: string | null;
}

/** RPT-1: "Ban kinh doanh" for a BM, "Phòng kinh doanh" for a UM or SUM, otherwise "Nhóm". */
export type GroupKind = 'BRANCH' | 'DEPARTMENT' | 'TEAM';
export const groupKindOf = (rank: string): GroupKind =>
  rank === 'BM'
    ? 'BRANCH'
    : rank === 'UM' || rank === 'SUM'
      ? 'DEPARTMENT'
      : 'TEAM';

export interface ReportRow {
  key: string;
  /** `item`: a row of a report not laid out by agent, such as the funnel by source (R3). */
  kind: 'group' | 'agent' | 'unassigned' | 'item';
  agentCode: string | null;
  name: string | null;
  groupKind: GroupKind | null;
  depth: number;
  parentKey: string | null;
  values: Metrics;
}

/**
 * RPT-1: rows follow the agent tree the person sees. A manager with a team gets a group row with the
 * team's total, then their own figures on a row of their own, then sub-teams, then individuals.
 * Someone with no team is one row. `unassigned` adds "Chưa phân công" at the end (RPT-3).
 */
export function buildReportTree(
  agents: readonly TreeAgent[],
  metrics: ReadonlyMap<string, Metrics>,
  unassigned?: Metrics,
): { rows: ReportRow[]; total: Metrics } {
  const inScope = new Set(agents.map((agent) => agent.agentCode));
  const children = new Map<string, TreeAgent[]>();
  const roots: TreeAgent[] = [];
  for (const agent of agents) {
    if (agent.managerCode && inScope.has(agent.managerCode))
      children.set(agent.managerCode, [
        ...(children.get(agent.managerCode) ?? []),
        agent,
      ]);
    else roots.push(agent);
  }
  const byName = (a: TreeAgent, b: TreeAgent) =>
    a.name.localeCompare(b.name, 'vi') ||
    a.agentCode.localeCompare(b.agentCode);
  const own = (code: string): Metrics => ({ ...metrics.get(code) });

  const rows: ReportRow[] = [];
  /** Adds an agent's rows and returns the total of their whole branch. */
  const visit = (
    agent: TreeAgent,
    depth: number,
    parentKey: string | null,
  ): Metrics => {
    const team = [...(children.get(agent.agentCode) ?? [])].sort(byName);
    if (team.length === 0) {
      const values = own(agent.agentCode);
      rows.push({
        key: `agent:${agent.agentCode}`,
        kind: 'agent',
        agentCode: agent.agentCode,
        name: agent.name,
        groupKind: null,
        depth,
        parentKey,
        values,
      });
      return values;
    }
    const groupKey = `group:${agent.agentCode}`;
    const group: ReportRow = {
      key: groupKey,
      kind: 'group',
      agentCode: agent.agentCode,
      name: agent.name,
      groupKind: groupKindOf(agent.rank),
      depth,
      parentKey,
      values: {},
    };
    rows.push(group);
    const mine = own(agent.agentCode);
    rows.push({
      key: `agent:${agent.agentCode}`,
      kind: 'agent',
      agentCode: agent.agentCode,
      name: agent.name,
      groupKind: null,
      depth: depth + 1,
      parentKey: groupKey,
      values: mine,
    });
    const total = { ...mine };
    // Sub-teams before individuals
    const managers = team.filter((member) => children.has(member.agentCode));
    const individuals = team.filter(
      (member) => !children.has(member.agentCode),
    );
    for (const member of [...managers, ...individuals])
      addMetrics(total, visit(member, depth + 1, groupKey));
    group.values = total;
    return total;
  };

  const total: Metrics = {};
  for (const root of [...roots].sort(byName))
    addMetrics(total, visit(root, 0, null));
  if (unassigned) {
    rows.push({
      key: 'unassigned',
      kind: 'unassigned',
      agentCode: null,
      name: null,
      groupKind: null,
      depth: 0,
      parentKey: null,
      values: unassigned,
    });
    addMetrics(total, unassigned);
  }
  return { rows, total };
}
