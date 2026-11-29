import { Link } from 'react-router-dom'
import { DataTable } from './DataTable'
import { Badge, FoldPanel, TruncatedText } from './ui'
import { formatVnd, t } from '../i18n'
import { groupLabel, rolesLabel } from '../lib/clientLabels'
import type { ClientPolicy } from '../lib/types'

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
  return (
    <FoldPanel title={t('clients.products')}>
      {policy.products.length === 0 ? (
        // COV-4: without product detail only the policy count is known
        <p className="text-caption text-ink-meta">{t('clients.noProducts')}</p>
      ) : (
        <DataTable<ClientPolicy['products'][number]>
          rows={policy.products}
          rowKey={(product) => `${product.productCode}-${product.insuredClientId ?? product.insuredName ?? ''}`}
          minWidth={860}
          fill={false}
          columns={[
            {
              key: 'product',
              title: t('clients.product'),
              width: 200,
              render: (_value, product) => (
                <TruncatedText text={product.catalogueName ?? product.productName ?? product.productCode}>
                  {/* TENANT-5: a product of the catalogue opens its page */}
                  {product.catalogueName ? (
                    <Link to={`/products/${encodeURIComponent(product.productCode)}`} className="text-primary hover:underline">
                      {product.catalogueName}
                    </Link>
                  ) : (
                    (product.productName ?? product.productCode)
                  )}
                  <span className="ml-1 text-ink-meta">{product.productCode}</span>
                </TruncatedText>
              ),
            },
            { key: 'insured', title: t('clients.productInsured'), width: 140, ellipsis: true, render: (_value, product) => product.insuredName ?? '-' },
            { key: 'group', title: t('clients.productGroup'), width: 120, ellipsis: true, render: (_value, product) => groupLabel(product.group) },
            { key: 'role', title: t('clients.productRole'), width: 72, render: (_value, product) => product.productRole },
            { key: 'sumAssured', title: t('clients.sumAssured'), width: 120, align: 'right', className: 'tabular-nums', render: (_value, product) => formatVnd(product.sumAssuredVnd) },
            { key: 'annualPremium', title: t('clients.annualPremium'), width: 104, align: 'right', className: 'tabular-nums', render: (_value, product) => formatVnd(product.annualPremiumVnd) },
            { key: 'status', title: t('clients.productStatus'), width: 104, ellipsis: true, render: (_value, product) => product.status ?? '-' },
          ]}
        />
      )}
    </FoldPanel>
  )
}
