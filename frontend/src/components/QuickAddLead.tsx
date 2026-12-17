import { UserPlus } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { t } from '../i18n'
import { FAB_CLASS, fabBottom } from '../lib/floatingButtons'
import { useUrlState } from '../lib/useUrlState'
import { Dialog, Spinner } from './ui'

// The form and its pickers load only when someone opens it, so the frame stays light
const LeadCreateForm = lazy(() => import('./LeadCreateForm').then((module) => ({ default: module.LeadCreateForm })))

/**
 * Decided 18/12/2026 (owner): a round button on every screen, above the notebook's, that opens the
 * form adding a lead (LEAD-3). Whether it is open lives in the URL (`?addLead=1`), as on the lead list.
 */
export function QuickAddLead({ manages, aboveAssistant }: { manages: boolean; aboveAssistant: boolean }) {
  const url = useUrlState()
  const navigate = useNavigate()
  const open = url.get('addLead') === '1'
  const busy = open || url.get('ai') !== '' || url.get('notes') === '1'
  const close = () => url.set({ addLead: null })
  return (
    <>
      <button
        type="button"
        onClick={() => url.set({ addLead: '1' }, { push: true })}
        aria-label={t('leads.quickAdd')}
        title={t('leads.quickAdd')}
        style={{ bottom: fabBottom(1, aboveAssistant) }}
        className={cn(
          FAB_CLASS,
          busy && 'pointer-events-none opacity-0',
        )}
      >
        <UserPlus aria-hidden size={22} />
      </button>
      <Dialog size="xl" title={t('leads.addTitle')} open={open} onClose={close}>
        {open && (
          <Suspense fallback={<Spinner />}>
            <LeadCreateForm
              manages={manages}
              onClose={close}
              onCreated={(id) => navigate(`/leads/${id}`)}
            />
          </Suspense>
        )}
      </Dialog>
    </>
  )
}
