import { Link } from 'react-router-dom'
import { DataTable } from './DataTable'
import type { DataColumns } from './DataTable'
import { ProductName, ProductStatus, SumAssured } from './ProductCells'
import { Badge, FoldPanel, NotSet, TruncatedText } from './ui'
import { formatVnd, t } from '../i18n'
import { groupLabel, rolesLabel } from '../lib/clientLabels'
import { columnsWidth, fitTitles } from '../lib/columnTitles'
import type { ClientPolicy } from '../lib/types'

type ProductLine = ClientPolicy['products'][number]
const MONEY = 'whitespace-nowrap tabular-nums'

/** A row of a fact list; the list's `FACT_GRID` (lib/factGrid.ts) lines the rows up. */
export function Fact({ label, value, children }: { label: string; value?: string | number | null; /** Kept for callers; the list sets the width now. */ narrow?: boolean; children?: React.ReactNode }) {
  return (
    <div className="col-span-2 grid grid-cols-subgrid gap-x-3 border-b border-band py-2 text-caption">
      <dt className="text-ink-meta">{label}</dt>
      <dd className="min-w-0 break-words text-ink-body">{children ?? value ?? '-'}</dd>
    </div>
  )
}

/** Status, the client's roles on it and whether it was entered by hand. */
export function PolicyBadges({ policy }: { policy: ClientPolicy }) {
  return (
    <>
      {/* A policy known only by its number has no status yet */}
      {policy.status ? <Badge tone={policy.active ? 'success' : 'warning'}>{policy.status}</Badge> : <Badge tone="muted">{t('clients.noStatus')}</Badge>}
      {policy.roles.map((role) => (
        <Badge key={role} tone="muted">
          {rolesLabel([role])}
        </Badge>
      ))}
    </>
  )
}

/** CUS-11: everyone on the policy with their roles; a person this viewer may open is a link (CUS-5). */
export function PolicyPeople({ people }: { people: ClientPolicy['people'] }) {
  if (people.length === 0) return null
  return (
    <FoldPanel title={t('clients.people')}>
      <ul className="space-y-1 text-caption text-ink-body">
        {people.map((person, index) => (
          <li key={person.clientId ?? `${person.name}-${index}`} className="flex flex-wrap items-center gap-x-2">
            {person.clientId && !person.self ? (
              <Link to={`/clients/${person.clientId}`} className="text-primary hover:underline">
                {person.name || '-'}
              </Link>
            ) : (
              <span>{person.name || '-'}</span>
            )}
            {person.self && <span className="text-ink-meta">{t('clients.selfMark')}</span>}
            <span className="text-ink-meta">{rolesLabel(person.roles)}</span>
          </li>
        ))}
      </ul>
    </FoldPanel>
  )
}

/** CUS-8: every current agent and share. */
export function PolicyAgents({ policy }: { policy: ClientPolicy }) {
  return (
    <FoldPanel title={t('clients.policyAgents')}>
      <ul className="space-y-1 text-caption text-ink-body">
        {policy.agents.map((agent) => (
          <li key={agent.agentCode} className="flex flex-wrap items-center gap-2">
            <span>{`${agent.name ?? agent.agentCode} (${agent.agentCode})`}</span>
            {agent.splitPercent !== null && <span className="tabular-nums text-ink-meta">{agent.splitPercent}%</span>}
            {agent.isServicing && <Badge tone="info">{t('clients.servicing')}</Badge>}
          </li>
        ))}
      </ul>
    </FoldPanel>
  )
}

/** PRD-1 + TENANT-5: the policy's product lines, each linked to the catalogue when it knows the product. */
export function PolicyProducts({ policy }: { policy: ClientPolicy }) {
  const annual = policy.products.some((product) => product.annualPremiumVnd !== null)
  const columns: DataColumns<ProductLine> = fitTitles([
    { key: 'lineNo', title: t('productLines.col.lineNo'), width: 76, align: 'right', className: 'tabular-nums text-ink-meta', render: (_value, product) => product.lineNo ?? '-' },
    { key: 'type', title: t('productLines.col.type'), width: 190, render: (_value, product) => <TruncatedText text={product.productType ?? product.productRole} /> },
    { key: 'product', title: t('productLines.col.name'), width: 300, render: (_value, product) => <ProductName name={product.catalogueName ?? product.productName ?? product.productCode} code={product.productCode} inCatalogue={!!product.catalogueName} /> },
    { key: 'insured', title: t('clients.productInsured'), width: 180, render: (_value, product) => (product.insuredName ? <TruncatedText text={product.insuredName} /> : <NotSet />) },
    { key: 'sumAssured', title: t('clients.sumAssured'), width: 140, align: 'right', className: MONEY, render: (_value, product) => <SumAssured value={product.sumAssuredVnd} note={product.sumAssuredNote} /> },
    { key: 'premium', title: t('productLines.col.premium'), width: 140, align: 'right', className: MONEY, render: (_value, product) => (product.premiumVnd === null ? '-' : formatVnd(product.premiumVnd)) },
    ...(annual ? [{ key: 'annualPremium', title: t('clients.annualPremium'), width: 120, align: 'right' as const, className: MONEY, render: (_value: unknown, product: ProductLine) => (product.annualPremiumVnd === null ? '-' : formatVnd(product.annualPremiumVnd)) }] : []),
    { key: 'status', title: t('clients.productStatus'), width: 230, render: (_value, product) => <ProductStatus status={product.status} active={product.active} /> },
    { key: 'group', title: t('clients.productGroup'), width: 210, className: 'whitespace-nowrap', render: (_value, product) => groupLabel(product.group) },
  ])
  return (
    <FoldPanel title={t('clients.products')}>
      {policy.products.length === 0 ? (
        // COV-4: without product detail only the policy count is known
        <p className="text-caption text-ink-meta">{t('clients.noProducts')}</p>
      ) : (
        <DataTable<ProductLine>
          rows={policy.products}
          rowKey={(product) => String(policy.products.indexOf(product))}
          minWidth={columnsWidth(columns)}
          fill={false}
          columns={columns}
        />
      )}
    </FoldPanel>
  )
}
