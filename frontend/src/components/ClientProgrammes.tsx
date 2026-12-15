import { FileInput } from 'lucide-react'
import { useMe } from '../auth/useMe'
import { formatVnd, t } from '../i18n'
import { canImportProductLines } from '../lib/nav'
import { programmeRows } from '../lib/clientCare'
import type { ProgrammeRow } from '../lib/clientCare'
import { groupLabel } from '../lib/clientLabels'
import { showDate } from '../lib/leadLabels'
import type { ClientDetail } from '../lib/types'
import { columnsWidth, fitTitles } from '../lib/columnTitles'
import { DataTable } from './DataTable'
import type { DataColumns } from './DataTable'
import { ProductName, SumAssured } from './ProductCells'
import { productStatusCell } from '../lib/statusCell'
import { LinkButton, NotSet, TruncatedText } from './ui'

const MONEY = 'whitespace-nowrap tabular-nums'

/**
 * Decided 26/11/2026: "Chi tiết chương trình" on the client page: every programme (product line) on
 * the client's policies in one table. The policy number opens the policy in the "Hợp đồng" tab; a
 * product of the shared catalogue opens its page (TENANT-5). Decided 07/12/2026 (owner): the columns of
 * the insurer's product file.
 */
export function ClientProgrammes({ detail, onOpenPolicy }: { detail: ClientDetail; onOpenPolicy: (policyNo: string) => void }) {
  const { data: me } = useMe()
  const rows = programmeRows(detail.policies)
  // "Phí năm" comes only from a line typed by hand or from 04_Policy_Products
  const annual = rows.some((row) => row.annualPremiumVnd !== null)
  const columns: DataColumns<ProgrammeRow> = fitTitles([
    {
      key: 'policy',
      title: t('clients.programmePolicy'),
      width: 116,
      render: (_value, row) => (
        <button type="button" className="cursor-pointer text-primary tabular-nums hover:underline" onClick={() => onOpenPolicy(row.policyNo)}>
          {row.policyNo}
        </button>
      ),
    },
    { key: 'lineNo', title: t('productLines.col.lineNo'), width: 76, align: 'right', className: 'tabular-nums text-ink-meta', render: (_value, row) => row.lineNo ?? '-' },
    { key: 'type', title: t('productLines.col.type'), width: 190, render: (_value, row) => (row.productType ?? row.role ? <TruncatedText text={row.productType ?? row.role ?? ''} /> : '-') },
    {
      key: 'name',
      title: t('clients.programme'),
      width: 320,
      render: (_value, row) =>
        row.hasDetail ? (
          <ProductName name={row.name} code={row.productCode} inCatalogue={row.inCatalogue} />
        ) : (
          // COV-4: the policy is known, its products are not yet
          <span className="text-ink-meta">{t('clients.programmeNoDetail')}</span>
        ),
    },
    { key: 'insured', title: t('clients.productInsured'), width: 190, render: (_value, row) => (row.insuredName ? <TruncatedText text={row.insuredName} /> : <NotSet />) },
    { key: 'sumAssured', title: t('clients.sumAssured'), width: 150, align: 'right', className: MONEY, render: (_value, row) => <SumAssured value={row.sumAssuredVnd} note={row.sumAssuredNote} /> },
    { key: 'premium', title: t('productLines.col.premium'), width: 150, align: 'right', className: MONEY, render: (_value, row) => (row.premiumVnd === null ? '-' : formatVnd(row.premiumVnd)) },
    ...(annual ? [{ key: 'annualPremium', title: t('clients.annualPremium'), width: 130, align: 'right' as const, className: MONEY, render: (_value: unknown, row: ProgrammeRow) => (row.annualPremiumVnd === null ? '-' : formatVnd(row.annualPremiumVnd)) }] : []),
    // Wide enough for "Đã chấm dứt hiệu lực BH" with its icon
    { key: 'status', title: t('clients.productStatus'), width: 230, ...productStatusCell<ProgrammeRow>((row) => row) },
    { key: 'group', title: t('clients.productGroup'), width: 210, className: 'whitespace-nowrap', render: (_value, row) => (row.group ? groupLabel(row.group) : '-') },
    { key: 'start', title: t('clients.programmeStart'), width: 128, className: 'tabular-nums', render: (_value, row) => showDate(row.startDate) ?? '-' },
  ])
  return (
    <section className="rounded-lg border border-band bg-canvas p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-subhead text-ink">{t('clients.programmes')}</h2>
        {/* Decided 07/12/2026 (owner): the product file of customers already in the CRM, from their page too */}
        {me && canImportProductLines(me) && (
          <LinkButton to="/products/import" variant="secondary">
            <FileInput aria-hidden size={16} />
            {t('imports.openProductImport')}
          </LinkButton>
        )}
      </div>
      <p className="mt-1 mb-3 text-caption text-ink-meta">{t('clients.programmesHelp')}</p>
      {rows.length === 0 ? (
        <p className="text-caption text-ink-meta">{t('clients.programmesEmpty')}</p>
      ) : (
        <DataTable<ProgrammeRow>
          rows={rows}
          rowKey="key"
          minWidth={columnsWidth(columns)}
          fill={false}
          columns={columns}
        />
      )}
    </section>
  )
}
