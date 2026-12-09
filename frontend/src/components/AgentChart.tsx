import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getViewportForBounds,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  useViewport,
} from '@xyflow/react'
import type { Edge, Node, NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ChevronDown, ChevronUp, Minus, Plus, RotateCcw, Scan } from 'lucide-react'
import { createContext, use, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { t } from '../i18n'
import { CHART_BOX, chartLayout } from '../lib/agentChart'
import { canDropOn } from '../lib/agentTree'
import { useChartPositions } from '../lib/chartPositions'
import { initials } from '../lib/initials'
import type { TreeIndex } from '../lib/agentTree'
import { AGENT_STATUSES } from '../lib/types'
import type { AgentNode } from '../lib/types'
import { Button, IconButton } from './ui'

const INACTIVE = AGENT_STATUSES[1]
const MIN_ZOOM = 0.15
const MAX_ZOOM = 1.5
// React Flow's own fitView padding, so a refit frames the tree as the first view does
const FIT_PADDING = '5%'

type AgentBoxData = { agent: AgentNode; team: number; expanded: boolean }
type AgentBoxNode = Node<AgentBoxData, 'agent'>

/** What every box needs to draw itself, changing while one is dragged (kept out of the nodes). */
const ChartState = createContext<{
  selected: string | null
  dragging: AgentNode | null
  over: string | null
  teamSize: Map<string, number>
  searching: boolean
  toggle: (code: string) => void
}>({
  selected: null,
  dragging: null,
  over: null,
  teamSize: new Map(),
  searching: false,
  toggle: () => {},
})

/**
 * One agent as a card: their initials, name, rank and code, and on the bottom edge the size of their
 * team, which opens or closes it (decided 09/12/2026, owner).
 */
function AgentBox({ data }: NodeProps<AgentBoxNode>) {
  const { agent, team, expanded } = data
  const { selected, dragging, over, teamSize, searching, toggle } = use(ChartState)
  const isSelected = selected === agent.agentCode
  const isDragged = dragging?.agentCode === agent.agentCode
  const target = dragging && !isDragged ? canDropOn(dragging, agent) : false
  const inactive = agent.status === INACTIVE
  const size = teamSize.get(agent.agentCode) ?? 0
  return (
    <div className="relative" style={{ width: CHART_BOX.width }}>
      <Handle type="target" position={Position.Top} isConnectable={false} className="agent-flow-handle" />
      <div
        className={[
          'flex h-[76px] w-full cursor-pointer items-center gap-3 rounded-lg border px-3 text-left text-caption transition-colors duration-200 ease-out motion-reduce:transition-none',
          isSelected || over === agent.agentCode ? 'border-primary bg-band-blue' : 'border-band bg-canvas hover:bg-chrome',
          dragging && !isDragged && !target ? 'opacity-50' : '',
        ].join(' ')}
        title={agent.name}
      >
        <span
          aria-hidden
          className={`flex size-10 flex-none items-center justify-center rounded-full text-[13px] font-medium ${isSelected ? 'bg-primary text-on-primary' : 'bg-chrome text-ink-meta'}`}
        >
          {initials(agent.name)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={`truncate font-medium ${isSelected ? 'text-primary-deep' : 'text-ink'}`}>{agent.name}</span>
          <span className="truncate text-ink-meta tabular-nums">
            {agent.rank} · {agent.agentCode}
          </span>
          {inactive && (
            <span className="flex items-center gap-1.5 text-warning">
              <span aria-hidden className="size-1.5 flex-none rounded-full bg-warning" />
              {t('agents.inactive')}
            </span>
          )}
        </span>
      </div>
      {team > 0 && (
        <button
          type="button"
          // React Flow leaves `nodrag` elements to the page: a click here never starts a drag
          className="nodrag nopan absolute top-[76px] left-1/2 z-10 flex h-6 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center gap-0.5 rounded-md border border-band bg-canvas px-1.5 text-caption text-ink-meta tabular-nums transition-colors duration-200 ease-out hover:border-primary hover:text-primary disabled:cursor-default disabled:hover:border-band disabled:hover:text-ink-meta motion-reduce:transition-none"
          disabled={searching}
          title={t('agents.teamSize', { count: size })}
          onClick={(event) => {
            event.stopPropagation()
            toggle(agent.agentCode)
          }}
          aria-expanded={expanded}
          aria-label={expanded ? t('agents.collapseBranch', { name: agent.name }) : t('agents.expandBranch', { name: agent.name })}
        >
          {size}
          {expanded ? <ChevronUp aria-hidden size={12} /> : <ChevronDown aria-hidden size={12} />}
        </button>
      )}
      <Handle type="source" position={Position.Bottom} isConnectable={false} className="agent-flow-handle" />
    </div>
  )
}

const NODE_TYPES = { agent: AgentBox }

/** UI-1: React Flow's own labels for screen readers, in Vietnamese. */
const ARIA_LABELS = {
  'node.a11yDescription.default': t('agents.flow.nodeHint'),
  'node.a11yDescription.keyboardDisabled': t('agents.flow.nodeHint'),
  'node.a11yDescription.ariaLiveMessage': () => '',
  'controls.ariaLabel': t('agents.flow.controls'),
  'controls.zoomIn.ariaLabel': t('agents.flow.zoomIn'),
  'controls.zoomOut.ariaLabel': t('agents.flow.zoomOut'),
  'controls.fitView.ariaLabel': t('agents.flow.fitView'),
  'minimap.ariaLabel': t('agents.flow.minimap'),
}

interface ChartProps {
  index: TreeIndex
  isExpanded: (code: string) => boolean
  toggle: (code: string) => void
  /** The agents a search keeps, with everyone above them; null without a search. */
  shown: Set<string> | null
  selected: string | null
  onSelect: (code: string) => void
  canMove: boolean
  /** Asks to put `code` under `managerCode`; the page confirms first. */
  onMove: (code: string, managerCode: string) => void
  /** Decided 09/12/2026: the GA director heads the tree, so their box is never dropped under anyone. */
  director?: string | null
  /** The overview in a corner, for the enlarged chart; it would cover boxes in a small frame. */
  minimap?: boolean
  /**
   * The enlarged chart's own controls (search, open / close all), drawn in a bar above it with
   * "Định dạng lại" and the zoom; without it those float on the chart.
   */
  toolbar?: ReactNode
}

/**
 * AGT-8, decided 09/12/2026 (owner): the agent tree as an org chart on React Flow, each agent a box
 * joined to their manager. The chart pans and zooms (mouse, touch), with a minimap and a "fit"
 * button. A box drags freely, with the shown part of their team, and stays where it is dropped
 * (`useChartPositions`); "Định dạng lại" puts every box back where the tree places it. Dropped onto
 * another box, it asks to move that agent, with everyone below them, under the other (AGT-5).
 */
export function AgentChart(props: ChartProps) {
  return (
    <ReactFlowProvider>
      <Chart {...props} />
    </ReactFlowProvider>
  )
}

function Chart({ index, isExpanded, toggle, shown, selected, onSelect, canMove, onMove, director = null, minimap = false, toolbar }: ChartProps) {
  const { boxes, links } = useMemo(() => chartLayout(index, isExpanded, shown), [index, isExpanded, shown])
  const { positions, place, forget, reset } = useChartPositions()
  // Where the tree puts each box, unless the user dragged it somewhere
  const laidOut = useMemo<AgentBoxNode[]>(
    () =>
      boxes.map(({ agent, x, y, team, expanded }) => ({
        id: agent.agentCode,
        type: 'agent',
        position: positions[agent.agentCode] ?? { x, y },
        data: { agent, team, expanded },
        ariaLabel: `${agent.rank} ${agent.name} (${agent.agentCode})`,
      })),
    [boxes, positions],
  )
  const edges = useMemo<Edge[]>(
    () =>
      links.map(({ from, to }) => ({
        id: `${from}-${to}`,
        source: from,
        target: to,
        type: 'smoothstep',
        focusable: false,
      })),
    [links],
  )
  const [nodes, setNodes, onNodesChange] = useNodesState<AgentBoxNode>(laidOut)
  // The tree decides where boxes sit: a change of tree, branch or search lays them out again
  useEffect(() => {
    setNodes(laidOut)
  }, [laidOut, setNodes])

  const flow = useReactFlow<AgentBoxNode>()
  // The whole tree is framed once its boxes are measured (a dialog still opening has no size before),
  // and a search frames what it found
  // (opening a branch later keeps the view where the user put it)
  const measured = useNodesInitialized()
  const framed = useRef<Set<string> | null | undefined>(undefined)
  useEffect(() => {
    if (!measured || framed.current === shown) return
    framed.current = shown
    void flow.fitView({ duration: 200, maxZoom: 1 })
  }, [flow, measured, shown])

  const [dragging, setDragging] = useState<AgentNode | null>(null)
  const [over, setOver] = useState<string | null>(null)
  // The dragged box and its shown team, where they were when the drag began
  const branch = useRef(new Map<string, { x: number; y: number }>())
  // "Định dạng lại" (decided 09/12/2026, owner): every box back where the tree puts it, then the
  // whole tree in view, also after only panning or zooming (the button used to be off then, so a
  // chart zoomed out small had no way back). The frame comes from the tree's own layout, where
  // every box has the same size, and is set at once: fitView only queues a fit for React Flow's
  // next node update (none comes when no box moves), the boxes put back lose the sizes React Flow
  // measured, and an animated move from a small zoom was seen to stop on its first frame. The
  // selected agent stays selected.
  const frame = useRef<HTMLDivElement>(null)
  const resetLayout = () => {
    if (Object.keys(positions).length > 0) reset()
    const box = frame.current
    if (!box || boxes.length === 0) return
    const left = Math.min(...boxes.map(({ x }) => x))
    const top = Math.min(...boxes.map(({ y }) => y))
    const width = Math.max(...boxes.map(({ x }) => x)) + CHART_BOX.width - left
    const height = Math.max(...boxes.map(({ y }) => y)) + CHART_BOX.height - top
    void flow.setViewport(getViewportForBounds({ x: left, y: top, width, height }, box.clientWidth, box.clientHeight, MIN_ZOOM, 1, FIT_PADDING))
  }
  const resetButton = (
    <Button variant="secondary" title={t('agents.flow.resetHint')} onClick={resetLayout}>
      <RotateCcw aria-hidden size={16} />
      {/* A phone's bar keeps only the icon; the title still names it */}
      <span className="max-sm:sr-only">{t('agents.flow.reset')}</span>
    </Button>
  )
  const state = useMemo(
    () => ({
      selected,
      dragging,
      over,
      teamSize: index.teamSize,
      searching: !!shown,
      toggle,
    }),
    [selected, dragging, over, index.teamSize, shown, toggle],
  )

  const view = (
    <div ref={frame} className="agent-flow h-full w-full" aria-label={t('agents.chart')}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        ariaLabelConfig={ARIA_LABELS}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        fitView
        fitViewOptions={{ maxZoom: 1 }}
        onNodeClick={(_, node) => onSelect(node.id)}
        onNodeDragStart={(_, node) => {
          setDragging(node.data.agent)
          branch.current = new Map(nodes.filter((other) => other.id === node.id || other.data.agent.ancestors.includes(node.id)).map((other) => [other.id, other.position]))
        }}
        onNodeDrag={(_, node) => {
          // The team follows its manager
          const start = branch.current.get(node.id)
          if (start) {
            const dx = node.position.x - start.x
            const dy = node.position.y - start.y
            setNodes((current) =>
              current.map((other) => {
                const from = other.id === node.id ? undefined : branch.current.get(other.id)
                return from ? { ...other, position: { x: from.x + dx, y: from.y + dy } } : other
              }),
            )
          }
          // The box under the pointer that may take this agent and their team
          const target = canMove && node.id !== director ? flow.getIntersectingNodes(node).find((other) => !branch.current.has(other.id) && canDropOn(node.data.agent, other.data.agent)) : undefined
          setOver(target?.id ?? null)
        }}
        onNodeDragStop={(_, node) => {
          const target = over
          const start = branch.current.get(node.id)
          setDragging(null)
          setOver(null)
          if (target) {
            // The branch goes under its new manager, or back under the old one if the move is cancelled
            forget([...branch.current.keys()])
            setNodes(laidOut)
            onMove(node.id, target)
          } else if (start && (start.x !== node.position.x || start.y !== node.position.y)) {
            const dx = node.position.x - start.x
            const dy = node.position.y - start.y
            place(Object.fromEntries([...branch.current].map(([code, from]) => [code, { x: Math.round(from.x + dx), y: Math.round(from.y + dy) }])))
          }
          branch.current = new Map()
        }}
      >
        {!toolbar && <Panel position="top-left">{resetButton}</Panel>}
        <Background gap={24} size={1} />
        {!toolbar && <Controls showInteractive={false} />}
        {minimap && <MiniMap position="top-right" className="max-lg:hidden" pannable zoomable nodeBorderRadius={6} style={{ width: 160, height: 110 }} />}
      </ReactFlow>
    </div>
  )

  return (
    <ChartState value={state}>
      {toolbar ? (
        <div className="flex h-full flex-col">
          <div className="flex flex-none flex-wrap items-center gap-2 border-b border-band px-4 py-2 sm:px-6">
            {toolbar}
            <span className="ml-auto flex items-center gap-2">
              {resetButton}
              <span aria-hidden className="h-6 w-px bg-band" />
              <ZoomTools />
            </span>
          </div>
          <div className="min-h-0 flex-1">{view}</div>
        </div>
      ) : (
        view
      )}
    </ChartState>
  )
}

/** Zoom out, the zoom level, zoom in and the whole tree in view, for the enlarged chart's bar. */
function ZoomTools() {
  const flow = useReactFlow()
  const { zoom } = useViewport()
  return (
    <span className="flex items-center">
      <IconButton label={t('agents.flow.zoomOut')} disabled={zoom <= MIN_ZOOM + 0.001} onClick={() => void flow.zoomOut({ duration: 200 })}>
        <Minus aria-hidden size={16} />
      </IconButton>
      <span className="w-12 text-center text-caption text-ink-meta tabular-nums">{Math.round(zoom * 100)}%</span>
      <IconButton label={t('agents.flow.zoomIn')} disabled={zoom >= MAX_ZOOM - 0.001} onClick={() => void flow.zoomIn({ duration: 200 })}>
        <Plus aria-hidden size={16} />
      </IconButton>
      <IconButton label={t('agents.flow.fitView')} onClick={() => void flow.fitView({ duration: 200, maxZoom: 1 })}>
        <Scan aria-hidden size={16} />
      </IconButton>
    </span>
  )
}
