import { formatDateTime, t, tDynamic } from '../i18n'
import { assignmentLog } from '../lib/assignmentLog'
import type { AssignmentEntry } from '../lib/assignmentLog'
import { historyValue } from '../lib/leadLabels'
import { useLeadOptions } from '../lib/leadOptions'
import type { LeadDetail } from '../lib/types'
import { DataTable } from './DataTable'

/**
 * Decided 20/12/2026 (owner): "Lịch sử phân công". Who gave the lead to which agent and when, who
 * took it back, when it went to the pool and why, and the status changed in that same step.
 */
export function LeadAssignmentLog({ detail }: { detail: LeadDetail }) {
  const catalogue = useLeadOptions()
  const entries = assignmentLog(detail.history)
  if (entries.length === 0) return null
  const agent = (code: string | null) => historyValue('assignee', code, detail.agentNames, catalogue)
  const what = (entry: AssignmentEntry) => {
    switch (entry.kind) {
      case 'GIVEN':
        return t('leads.assignGiven', { to: agent(entry.to) })
      case 'MOVED':
        return t('leads.assignMoved', { from: agent(entry.from), to: agent(entry.to) })
      case 'TAKEN_BACK':
        return t('leads.assignTakenBack', { from: agent(entry.from) })
      case 'POOL':
        return t('leads.assignPool', { from: agent(entry.from), reason: historyValue('released', entry.reason, detail.agentNames, catalogue) })
    }
  }
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-subhead text-ink">{t('leads.assignLog')}</h2>
      <DataTable<AssignmentEntry>
        rows={entries}
        rowKey="id"
        minWidth={900}
        fill={false}
        columns={[
          { key: 'at', title: t('leads.at'), width: 152, className: 'whitespace-nowrap text-ink-meta', render: (_value, row) => formatDateTime(row.at) },
          {
            key: 'by',
            title: t('leads.assignBy'),
            width: 190,
            ellipsis: true,
            render: (_value, row) => (
              <>
                {row.by ? (detail.userNames[row.by] ?? '-') : t('leads.bySystem')}
                {row.imported && <span className="ml-1 text-ink-meta">{t('leads.viaImport')}</span>}
              </>
            ),
          },
          { key: 'what', title: t('leads.assignWhat'), width: 300, render: (_value, row) => <span className={row.kind === 'POOL' ? 'text-alert' : undefined}>{what(row)}</span> },
          {
            key: 'changes',
            title: t('leads.assignStatus'),
            width: 300,
            render: (_value, row) =>
              row.changes.length === 0 ? (
                <span className="text-ink-meta">-</span>
              ) : (
                <ul>
                  {row.changes.map((change) => (
                    <li key={change.id}>
                      {tDynamic(`historyField.${change.field}`, change.field)}: {historyValue(change.field, change.oldValue, detail.agentNames, catalogue)} →{' '}
                      {historyValue(change.field, change.newValue, detail.agentNames, catalogue)}
                    </li>
                  ))}
                </ul>
              ),
          },
        ]}
      />
    </section>
  )
}
