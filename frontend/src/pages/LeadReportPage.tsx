import { LeadAgentOverview } from '../components/LeadAgentOverview'
import { PageHeader } from '../components/ui'
import { t } from '../i18n'
import { useUrlState } from '../lib/useUrlState'

/**
 * Decided 15/12/2026 (owner): the GA's lead tracking sheet, one row per agent, is a screen of its
 * own in the sidebar ("Báo cáo lead") instead of a tab of the lead list. Lead managers see every
 * agent; a line manager (UM, BM) sees the agents of their line, as the API decides.
 */
export function LeadReportPage() {
  const url = useUrlState()
  return (
    <>
      <PageHeader title={t('leads.reportTitle')} />
      <LeadAgentOverview url={url} />
    </>
  )
}
