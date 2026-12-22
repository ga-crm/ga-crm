import { useQuery } from '@tanstack/react-query'
import { ArrowRight, LockKeyhole, Phone, ShieldCheck, UserRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { t } from '../../i18n'
import { careTone, interestTone } from '../../lib/leadLabels'
import { useLeadOptions } from '../../lib/leadOptions'
import { CUSTOMER_LOOK } from '../../lib/customerLook'
import { customerPath } from '../../lib/customerTags'
import { queries } from '../../lib/queries'
import type { ClientCard, LeadCard, TaggedCustomer } from '../../lib/types'
import { StageBadge } from '../StageBadge'
import { TierBadge } from '../TierBadge'
import { Badge, LinkButton, PhoneLine } from '../ui'

function Row({ icon: Icon, label, children }: { icon: typeof Phone; label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-7 items-center gap-2">
      <dt className="flex-none text-ink-meta" title={label}>
        <Icon aria-hidden size={15} />
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="min-w-0 flex-1 text-ink-body">{children}</dd>
    </div>
  )
}

function LeadTags({ card }: { card: LeadCard }) {
  const catalogue = useLeadOptions()
  return (
    <>
      <StageBadge stage={card.stage} />
      {card.careStatus && <Badge tone={careTone(card.careStatus)}>{catalogue.label('care_status', card.careStatus)}</Badge>}
      {card.interest && <Badge tone={interestTone(card.interest)}>{catalogue.label('interest', card.interest)}</Badge>}
    </>
  )
}

function ClientTags({ card }: { card: ClientCard }) {
  return (
    <>
      {card.tier && <TierBadge tier={card.tier} />}
      <Badge tone={card.activePolicies > 0 ? 'success' : 'muted'} icon={ShieldCheck}>
        {t('chat.customerPolicies', { count: card.activePolicies })}
      </Badge>
    </>
  )
}

/**
 * Decided 22/12/2026 (owner): the card of a customer tagged in a message. It is read for the person
 * looking: the phone is masked where they may not see it (PDP-3), and someone who may not open the
 * record sees only the name already written in the message.
 */
export function CustomerCard({ customer }: { customer: TaggedCustomer }) {
  const query = useQuery(queries.customerCard(customer))
  const card = query.data
  const look = CUSTOMER_LOOK[customer.kind]
  const closed = query.isSuccess && !card
  const Icon = closed ? LockKeyhole : look.icon
  const name = card?.name ?? customer.name
  return (
    <article aria-label={t('chat.customerCard', { name })} className="w-72 max-w-full overflow-hidden rounded-xl border border-band bg-canvas text-caption whitespace-normal text-ink-body">
      <div className="flex items-center gap-3 px-3 py-2.5">
        <span className={cn('flex size-10 flex-none items-center justify-center rounded-md', closed ? 'bg-band text-ink-meta' : look.tile)}>
          <Icon aria-hidden size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-link leading-5 font-medium text-ink" title={name}>
            {name}
          </p>
          <p className="text-[12px] leading-5 text-ink-meta">{t(look.label)}</p>
        </div>
      </div>
      {closed || query.isError ? (
        <p className="border-t border-band px-3 py-2 text-[12px] leading-5 text-ink-meta">{t(closed ? 'chat.customerClosed' : 'chat.customerFailed')}</p>
      ) : (
        <>
          {/* The same height while it loads, so the conversation does not jump */}
          <dl className={cn('min-h-23 border-t border-band px-3 py-2', !card && 'animate-pulse motion-reduce:animate-none')}>
            {card && (
              <>
                <Row icon={Phone} label={t('chat.customerPhone')}>
                  {card.phone ? <PhoneLine phone={card.phone} name={name} label={false} /> : <span className="text-ink-meta">{t('chat.customerNoPhone')}</span>}
                </Row>
                <Row icon={UserRound} label={t('chat.customerAgent')}>
                  <span className="block truncate" title={card.agents.join(', ')}>
                    {card.agents.join(', ') || t('leads.unassigned')}
                  </span>
                </Row>
                <div className="mt-1 flex flex-wrap gap-1">{card.kind === 'LEAD' ? <LeadTags card={card} /> : <ClientTags card={card} />}</div>
              </>
            )}
          </dl>
          <div className="flex flex-wrap gap-2 border-t border-band px-3 py-2">
            {card?.phoneShown && card.phone && (
              <LinkButton href={`tel:${card.phone}`} variant="secondary" className="flex-1 justify-center">
                <Phone aria-hidden size={15} />
                {t('leads.call')}
              </LinkButton>
            )}
            <LinkButton to={customerPath(customer)} variant="secondary" className="flex-1 justify-center">
              {t('chat.customerOpen')}
              <ArrowRight aria-hidden size={15} />
            </LinkButton>
          </div>
        </>
      )}
    </article>
  )
}
