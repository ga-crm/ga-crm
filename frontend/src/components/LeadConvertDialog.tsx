import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { CreateClientForm } from './ClientForms'
import { Alert, Dialog, Spinner } from './ui'
import { t } from '../i18n'
import { errorMessage } from '../lib/api'
import { queries } from '../lib/queries'

/**
 * Decided 10/12/2026 (owner): "Đã chốt" moves a lead to the clients. The agent fills the client's
 * required fields (MAN-2), prefilled from the lead; saving marks the lead won, adds the client and
 * links them in one step, then opens the client. The lead in the URL (`convert`) reopens it.
 */
export function LeadConvertDialog({ leadId, onClose }: { leadId: string | null; onClose: () => void }) {
  const navigate = useNavigate()
  const detail = useQuery({ ...queries.lead(leadId ?? ''), enabled: !!leadId })
  return (
    <Dialog size="xl" title={detail.data ? t('leads.convertTitle', { name: detail.data.lead.fullName }) : t('leads.convert')} description={t('leads.convertDescription')} open={!!leadId} onClose={onClose}>
      {detail.isPending && <Spinner />}
      {detail.isError && <Alert className="m-4">{errorMessage(detail.error)}</Alert>}
      {/* Already a client: nothing to convert */}
      {detail.data?.link && <Alert className="m-4">{t('errors.lead_already_client')}</Alert>}
      {detail.data && !detail.data.link && <CreateClientForm key={detail.data.lead.id} fromLead={detail.data.lead} onClose={onClose} onCreated={(id) => navigate(`/clients/${id}`)} />}
    </Dialog>
  )
}
