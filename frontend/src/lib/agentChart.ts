import { hierarchy, tree } from 'd3-hierarchy'
import type { TreeIndex } from './agentTree'
import type { AgentNode } from './types'

/** The room one agent card takes on the org chart, the team toggle on its bottom edge included. */
export const CHART_BOX = { width: 232, height: 96 }
/** Space between boxes side by side, and between a manager and their team. */
const GAP = { x: 24, y: 48 }

export interface ChartBox {
  agent: AgentNode
  /** Top-left corner, in chart units. */
  x: number
  y: number
  /** People right below this agent that the chart may show (a search hides the rest). */
  team: number
  expanded: boolean
}

/**
 * AGT-8 (decided 09/12/2026): where each shown agent sits on the org chart, managers above their
 * team, centred over it. A collapsed agent hides everyone below them; a search (`shown`) keeps only
 * the matches and those above them, and opens every branch on their way.
 */
export function chartLayout(
  index: TreeIndex,
  isExpanded: (code: string) => boolean,
  shown: Set<string> | null,
): { boxes: ChartBox[]; links: { from: string; to: string }[] } {
  const kept = (agent: AgentNode) => !shown || shown.has(agent.agentCode)
  const team = (code: string) => (index.children.get(code) ?? []).filter(kept)
  const open = (code: string) => (shown ? true : isExpanded(code))
  // One root above the GA's top agents, so several trees sit side by side
  type Datum = { agent: AgentNode | null }
  const root = hierarchy<Datum>({ agent: null }, (datum) =>
    !datum.agent
      ? index.roots.filter(kept).map((agent) => ({ agent }))
      : open(datum.agent.agentCode)
        ? team(datum.agent.agentCode).map((agent) => ({ agent }))
        : [],
  )
  tree<Datum>().nodeSize([CHART_BOX.width + GAP.x, CHART_BOX.height + GAP.y])(root)

  const boxes: ChartBox[] = []
  const links: { from: string; to: string }[] = []
  for (const node of root.descendants()) {
    const agent = node.data.agent
    if (!agent) continue
    boxes.push({
      agent,
      x: (node.x ?? 0) - CHART_BOX.width / 2,
      y: (node.depth - 1) * (CHART_BOX.height + GAP.y),
      team: team(agent.agentCode).length,
      expanded: open(agent.agentCode),
    })
    const manager = node.parent?.data.agent
    if (manager) links.push({ from: manager.agentCode, to: agent.agentCode })
  }
  return { boxes, links }
}
