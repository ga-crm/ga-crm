import type { AgentNode, AgentRank } from './types'

/**
 * Decided 16/12/2026 (owner): the levels of the agent tree, as the API checks them. SUM is the GA
 * director, then (decided 17/12/2026) AD, the Admin's own level, then BM, then UM, then FC and SA,
 * which the tree treats alike.
 */
const LEVEL: Record<AgentRank, number> = { SUM: 5, AD: 4, BM: 3, UM: 2, SA: 1, FC: 1 }

/** Decided 16/12/2026 (owner): a direct manager ranks above the agent; a level may be skipped. */
export const outranks = (manager: AgentRank, agent: AgentRank): boolean => LEVEL[manager] > LEVEL[agent]

/** DATA-5: the same comparison the server uses for names. */
export const normalizeName = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .replace(/đ/gi, 'd')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim()

export interface TreeIndex {
  roots: AgentNode[]
  children: Map<string, AgentNode[]>
  /** How many people are below each agent, at any depth (AGT-8). */
  teamSize: Map<string, number>
  byCode: Map<string, AgentNode>
}

/** Parents come from `ancestors`, which already excludes unknown managers and split-off cycles (AGT-3). */
export function indexTree(items: readonly AgentNode[]): TreeIndex {
  const byCode = new Map(items.map((item) => [item.agentCode, item]))
  const children = new Map<string, AgentNode[]>()
  const teamSize = new Map<string, number>()
  const roots: AgentNode[] = []

  for (const item of items) {
    const parent = item.ancestors.at(-1)
    // Someone seeing only their branch has no visible manager, which makes them a root here
    if (parent && byCode.has(parent)) {
      const siblings = children.get(parent)
      if (siblings) siblings.push(item)
      else children.set(parent, [item])
    } else {
      roots.push(item)
    }
    for (const ancestor of item.ancestors) teamSize.set(ancestor, (teamSize.get(ancestor) ?? 0) + 1)
  }
  return { roots, children, teamSize, byCode }
}

/** The agents a search finds, plus everyone above them, so each result shows where it sits. */
export function searchTree(items: readonly AgentNode[], query: string): Set<string> | null {
  const wanted = normalizeName(query)
  if (!wanted) return null
  const shown = new Set<string>()
  for (const item of items) {
    if (item.agentCode.includes(query.trim()) || normalizeName(item.name).includes(wanted)) {
      shown.add(item.agentCode)
      for (const ancestor of item.ancestors) shown.add(ancestor)
    }
  }
  return shown
}

export interface VisibleRow {
  agent: AgentNode
  level: number
}

/** Rows to draw, top to bottom. A list rather than nested elements keeps large trees fast. */
export function visibleRows(index: TreeIndex, isExpanded: (code: string) => boolean, shown: Set<string> | null): VisibleRow[] {
  const rows: VisibleRow[] = []
  const stack: VisibleRow[] = [...index.roots].reverse().map((agent) => ({ agent, level: 0 }))
  while (stack.length > 0) {
    const row = stack.pop()!
    if (shown && !shown.has(row.agent.agentCode)) continue
    rows.push(row)
    if (shown || isExpanded(row.agent.agentCode)) {
      const below = index.children.get(row.agent.agentCode) ?? []
      for (let i = below.length - 1; i >= 0; i--) stack.push({ agent: below[i], level: row.level + 1 })
    }
  }
  return rows
}

/** Everyone who may become this agent's manager: not themselves and nobody below them (AGT-5). */
export function managerCandidates(items: readonly AgentNode[], code?: string, rank?: AgentRank): AgentNode[] {
  return items.filter((item) => (!code || (item.agentCode !== code && !item.ancestors.includes(code))) && (!rank || outranks(item.rank, rank)))
}

/**
 * AGT-9: agent pickers list everyone in tree order (each agent under their manager), indented by
 * level. The API sorts by code, which only matches the tree while codes follow it; an agent added
 * by hand later (decided 26/11/2026) would otherwise show at the end under the wrong person.
 */
export function pickerRows(items: readonly AgentNode[]): VisibleRow[] {
  return visibleRows(indexTree(items), () => true, null)
}

/** Plain spaces collapse inside an `<option>`, so the indent uses no-break spaces. */
export const pickerLabel = ({ agent, level }: VisibleRow): string => `${'  '.repeat(level)}${agent.name} (${agent.agentCode})`

/**
 * AGT-5: whether `target` may become the manager of `moving`: not itself, nobody below it, a
 * change, and above the agent's level (decided 16/12/2026).
 */
export function canDropOn(moving: AgentNode, target: AgentNode): boolean {
  return target.agentCode !== moving.agentCode && !target.ancestors.includes(moving.agentCode) && moving.ancestors.at(-1) !== target.agentCode && outranks(target.rank, moving.rank)
}

/** An agent placed under a manager who does not rank above them. */
export interface RankIssue {
  agent: AgentNode
  manager: AgentNode
}

/**
 * Decided 17/12/2026 (owner): links made before the rank order was enforced stay as they are, and
 * the tree lists them so the director or Admin moves each agent by hand. In tree order.
 */
export function rankIssues(items: readonly AgentNode[]): RankIssue[] {
  const byCode = new Map(items.map((item) => [item.agentCode, item]))
  return pickerRows(items).flatMap(({ agent }) => {
    const manager = agent.managerCode ? byCode.get(agent.managerCode) : undefined
    return manager && !outranks(manager.rank, agent.rank) ? [{ agent, manager }] : []
  })
}
