import { lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import { t } from '../i18n'
import { useUrlState } from '../lib/useUrlState'
import { Dialog, Spinner } from './ui'

// The form and its pickers load only when someone opens it, so the frame stays light
const LeadCreateForm = lazy(() => import('./LeadCreateForm').then((module) => ({ default: module.LeadCreateForm })))

/**
 * Decided 18/12/2026 (owner): the form adding a lead (LEAD-3) on every screen, opened from the
 * utility button (`FloatingTools`). Whether it is open lives in the URL (`?addLead=1`), as on the lead list.
 */
export function QuickAddLead({ manages }: { manages: boolean }) {
  const url = useUrlState()
  const navigate = useNavigate()
  const open = url.get('addLead') === '1'
  const close = () => url.set({ addLead: null })
  return (
    <>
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
