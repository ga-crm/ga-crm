import { describe, expect, it } from 'vitest'
import { CHART_BOX, chartLayout } from '../src/lib/agentChart'
import { indexTree } from '../src/lib/agentTree'
import type { AgentNode } from '../src/lib/types'

const node = (agentCode: string, ancestors: string[] = []): AgentNode => ({
  agentCode,
  name: `Đại lý ${agentCode}`,
  rank: 'FC',
  managerCode: ancestors.at(-1) ?? null,
  ancestors,
  depth: ancestors.length,
  status: 'Đang hoạt động',
  userId: null,
})

const index = indexTree([node('1'), node('2', ['1']), node('3', ['1', '2']), node('4', ['1']), node('9')])
const all = () => true
const at = (layout: ReturnType<typeof chartLayout>, code: string) => layout.boxes.find((box) => box.agent.agentCode === code)!

describe('chartLayout', () => {
  it('AGT-8: a manager sits one row above their team, centred over it, and is linked to each', () => {
    const layout = chartLayout(index, all, null)
    expect(layout.boxes).toHaveLength(5)
    expect(at(layout, '2').y).toBeGreaterThan(at(layout, '1').y)
    expect(at(layout, '3').y).toBeGreaterThan(at(layout, '2').y)
    expect(at(layout, '2').y).toBe(at(layout, '4').y)
    const middle = (at(layout, '2').x + at(layout, '4').x) / 2
    expect(at(layout, '1').x).toBeCloseTo(middle)
    expect(layout.links).toEqual(
      expect.arrayContaining([
        { from: '1', to: '2' },
        { from: '1', to: '4' },
        { from: '2', to: '3' },
      ]),
    )
    expect(layout.links).toHaveLength(3)
  })

  it('boxes never overlap: two side by side are a box apart at least', () => {
    const layout = chartLayout(index, all, null)
    const row = layout.boxes.filter((box) => box.y === at(layout, '2').y).sort((a, b) => a.x - b.x)
    for (let i = 1; i < row.length; i++) expect(row[i].x - row[i - 1].x).toBeGreaterThanOrEqual(CHART_BOX.width)
  })

  it('a collapsed manager hides their team but still says how many are below', () => {
    const layout = chartLayout(index, (code) => code !== '1', null)
    expect(layout.boxes.map((box) => box.agent.agentCode).sort()).toEqual(['1', '9'])
    expect(at(layout, '1')).toMatchObject({ team: 2, expanded: false })
  })

  it('a search keeps the matches and those above them, every branch on the way open', () => {
    const layout = chartLayout(index, () => false, new Set(['1', '2', '3']))
    expect(layout.boxes.map((box) => box.agent.agentCode).sort()).toEqual(['1', '2', '3'])
    expect(at(layout, '1')).toMatchObject({ team: 1, expanded: true })
  })
})
