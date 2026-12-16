import { t } from '../i18n'
import { Button, Notice } from './ui'

/**
 * Decided 16/12/2026 (owner): a list opened from a notice shows only the leads or clients the notice
 * is about. It says so, and one click goes back to the whole list.
 */
export function NoticeListFilter({ kind, count, onClear }: { kind: 'leads' | 'clients'; count: number | undefined; onClear: () => void }) {
  return (
    <Notice>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>{kind === 'leads' ? t('notification.listFilter.leads', { count: count ?? 0 }) : t('notification.listFilter.clients', { count: count ?? 0 })}</span>
        <Button variant="ghost" onClick={onClear}>
          {kind === 'leads' ? t('notification.listFilter.clearLeads') : t('notification.listFilter.clearClients')}
        </Button>
      </span>
    </Notice>
  )
}
