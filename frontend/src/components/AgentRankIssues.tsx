import { useState } from 'react'
import { t } from '../i18n'
import { rankIssues } from '../lib/agentTree'
import type { AgentNode } from '../lib/types'
import { Button } from './ui'

/**
 * Decided 17/12/2026 (owner): the links of the tree that break its rank order (a manager who does
 * not rank above their agent) were made before the rule; they stay, and this band lists them so the
 * director or Admin moves each agent. Shown only to someone who may change the tree.
 */
export function AgentRankIssues({ items, onMove }: { items: readonly AgentNode[]; onMove: (code: string) => void }) {
  const [open, setOpen] = useState(false)
  const issues = rankIssues(items)
  if (issues.length === 0) return null
  return (
    <section aria-labelledby="rank-issues-title" className="rounded-md bg-warning-band px-3 py-2 text-caption text-ink-body">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="rank-issues-title" className="min-w-0 flex-1 font-medium text-ink">
          {t('agents.rankIssues.title', { count: issues.length })}
        </h2>
        <Button variant="ghost" aria-expanded={open} aria-controls="rank-issues-list" onClick={() => setOpen((value) => !value)}>
          {open ? t('agents.rankIssues.hide') : t('agents.rankIssues.show')}
        </Button>
      </div>
      {open && (
        <>
          <p className="mt-1 text-ink-meta">{t('agents.rankIssues.hint')}</p>
          {/* A long list scrolls inside the band, so the page itself never scrolls */}
          <ul id="rank-issues-list" className="mt-1 max-h-40 divide-y divide-band overflow-y-auto">
            {issues.map(({ agent, manager }) => (
              <li key={agent.agentCode} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                <span className="min-w-0 flex-1">
                  {t('agents.rankIssues.item', {
                    agent: agent.name,
                    agentCode: agent.agentCode,
                    agentRank: agent.rank,
                    manager: manager.name,
                    managerCode: manager.agentCode,
                    managerRank: manager.rank,
                  })}
                </span>
                <Button variant="ghost" onClick={() => onMove(agent.agentCode)}>
                  {t('agents.changeManager')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
