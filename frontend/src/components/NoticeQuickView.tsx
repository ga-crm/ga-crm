import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { formatDate, t, tDynamic } from '../i18n'
import { errorMessage } from '../lib/api'
import { notificationDetail, notificationText } from '../lib/notificationLabels'
import { queries } from '../lib/queries'
import type { NotificationItem } from '../lib/types'
import { Alert, Button, Dialog, DialogBody, DialogFooter, Spinner } from './ui'

/** The most a quick view lists; the list page has the rest. */
const QUICK_ROWS = 50

/**
 * Decided 16/12/2026 (owner): opening a team notice shows the leads or clients it is about right
 * there, each opening its page, with the whole list one click away. What the reader may not see is
 * left out by the API, as in the list.
 */
export function NoticeQuickView({ item, onClose }: { item: NotificationItem | null; onClose: () => void }) {
  const navigate = useNavigate()
  return (
    <Dialog title={item ? notificationText(item) : ''} description={item ? (notificationDetail(item) ?? undefined) : undefined} open={!!item} onClose={onClose} size="lg">
      {item && (
        <>
          <DialogBody className="min-h-40">{item.type === 'TEAM_CLIENT' ? <ClientRows item={item} onClose={onClose} /> : <LeadRows item={item} onClose={onClose} />}</DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose}>
              {t('common.close')}
            </Button>
            <Button
              onClick={() => {
                onClose()
                navigate(item.link)
              }}
            >
              {t(item.type === 'TEAM_CLIENT' ? 'notification.quick.allClients' : 'notification.quick.allLeads')}
            </Button>
          </DialogFooter>
        </>
      )}
    </Dialog>
  )
}

function LeadRows({ item, onClose }: { item: NotificationItem; onClose: () => void }) {
  const list = useQuery(queries.leads({ page: 1, pageSize: QUICK_ROWS, notice: item.id }))
  if (list.isPending) return <Spinner />
  if (list.isError) return <Alert>{errorMessage(list.error)}</Alert>
  if (list.data.items.length === 0) return <p className="py-6 text-center text-caption text-ink-meta">{t('notification.leadsGone')}</p>
  return (
    <ul className="divide-y divide-band">
      {list.data.items.map((lead) => (
        <QuickRow key={lead.id} to={`/leads/${lead.id}`} onClose={onClose} name={lead.fullName} meta={[lead.agentName ?? lead.assignedAgentCode ?? t('leads.unassigned'), tDynamic(`stage.${lead.stage}`, lead.stage), formatDate(lead.leadDate)]} />
      ))}
    </ul>
  )
}

function ClientRows({ item, onClose }: { item: NotificationItem; onClose: () => void }) {
  const list = useQuery(queries.clients({ page: 1, pageSize: QUICK_ROWS, notice: item.id, agents: 'ALL' }))
  if (list.isPending) return <Spinner />
  if (list.isError) return <Alert>{errorMessage(list.error)}</Alert>
  if (list.data.items.length === 0) return <p className="py-6 text-center text-caption text-ink-meta">{t('notification.clientsGone')}</p>
  return (
    <ul className="divide-y divide-band">
      {list.data.items.map((client) => (
        <QuickRow
          key={client.id}
          to={`/clients/${client.id}`}
          onClose={onClose}
          name={client.name}
          meta={[client.agents.map((agent) => agent.name ?? agent.agentCode).join(', '), t('notification.quick.policies', { count: client.totalPolicies })]}
        />
      ))}
    </ul>
  )
}

function QuickRow({ to, name, meta, onClose }: { to: string; name: string; meta: string[]; onClose: () => void }) {
  return (
    <li>
      <Link to={to} onClick={onClose} className="flex flex-col gap-0.5 py-2.5 hover:bg-chrome">
        <span className="text-link font-medium text-primary">{name}</span>
        <span className="text-caption text-ink-meta">{meta.filter(Boolean).join(' · ')}</span>
      </Link>
    </li>
  )
}
