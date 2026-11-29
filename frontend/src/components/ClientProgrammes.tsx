import { Link } from 'react-router-dom'
import { formatVnd, t } from '../i18n'
import { programmeRows } from '../lib/clientCare'
import type { ProgrammeRow } from '../lib/clientCare'
import { groupLabel } from '../lib/clientLabels'
import { showDate } from '../lib/leadLabels'
import type { ClientDetail } from '../lib/types'
import { DataTable } from './DataTable'
import { Badge, TruncatedText } from './ui'

/**
 * Decided 26/11/2026: "Chi tiết chương trình" on the client page: every programme (product line) on
 * the client's policies in one table. The policy number opens the policy in the "Hợp đồng" tab; a
 * product of the shared catalogue opens its page (TENANT-5).
 */
export function ClientProgrammes({ detail, onOpenPolicy }: { detail: ClientDetail; onOpenPolicy: (policyNo: string) => void }) {
  const rows = programmeRows(detail.policies)
  return (
    <section className="rounded-lg border border-band bg-canvas p-5">
      <h2 className="text-subhead text-ink">{t('clients.programmes')}</h2>
      <p className="mt-1 mb-3 text-caption text-ink-meta">{t('clients.programmesHelp')}</p>
      {rows.length === 0 ? (
        <p className="text-caption text-ink-meta">{t('clients.programmesEmpty')}</p>
      ) : (
        // The name column takes what is left: at least 248 px of the table's minimum width
        <DataTable<ProgrammeRow>
          rows={rows}
          rowKey="key"
          minWidth={1260}
          fill={false}
          columns={[
            {
              key: 'name',
              title: t('clients.programme'),
              width: 248,
              render: (_value, row) => (
                // Decided 29/11/2026: a name too long for the column shows whole in a tooltip
                <TruncatedText text={[row.name, row.role].filter(Boolean).join(' ')}>
                  {row.productCode === null ? (
                    // COV-4: the policy is known, its products are not yet
                    <span className="text-ink-meta">{t('clients.programmeNoDetail')}</span>
                  ) : row.inCatalogue ? (
                    <Link to={`/products/${encodeURIComponent(row.productCode)}`} className="text-primary hover:underline">
                      {row.name}
                    </Link>
                  ) : (
                    row.name
                  )}
                  {row.role && <span className="ml-1 text-ink-meta">{row.role}</span>}
                </TruncatedText>
              ),
            },
            {
              key: 'policy',
              title: t('clients.programmePolicy'),
              width: 132,
              render: (_value, row) => (
                <button type="button" className="cursor-pointer text-primary tabular-nums hover:underline" onClick={() => onOpenPolicy(row.policyNo)}>
                  {row.policyNo}
                </button>
              ),
            },
            { key: 'insured', title: t('clients.productInsured'), width: 184, ellipsis: true, render: (_value, row) => <span title={row.insuredName ?? undefined}>{row.insuredName ?? '-'}</span> },
            { key: 'group', title: t('clients.productGroup'), width: 140, ellipsis: true, render: (_value, row) => (row.group ? groupLabel(row.group) : '-') },
            { key: 'sumAssured', title: t('clients.sumAssured'), width: 136, align: 'right', className: 'whitespace-nowrap tabular-nums', render: (_value, row) => (row.sumAssuredVnd === null ? '-' : formatVnd(row.sumAssuredVnd)) },
            { key: 'annualPremium', title: t('clients.annualPremium'), width: 124, align: 'right', className: 'whitespace-nowrap tabular-nums', render: (_value, row) => (row.annualPremiumVnd === null ? '-' : formatVnd(row.annualPremiumVnd)) },
            { key: 'start', title: t('clients.programmeStart'), width: 128, className: 'tabular-nums', render: (_value, row) => showDate(row.startDate) ?? '-' },
            // Wide enough for "Đang hiệu lực" and "Mất hiệu lực" with their icon (29/11/2026)
            {
              key: 'status',
              title: t('clients.productStatus'),
              width: 168,
              render: (_value, row) => (row.status ? <Badge tone={row.policyActive ? 'success' : 'warning'}>{row.status}</Badge> : <span className="text-ink-meta">-</span>),
            },
          ]}
        />
      )}
    </section>
  )
}
