import { UserRound } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { t } from '../../i18n'
import { CUSTOMER_LOOK } from '../../lib/customerLook'
import type { ChatMember, CustomerCard } from '../../lib/types'

/** The heading an option stands under: members, then clients and leads apart, so neither hides the other. */
const groupOf = (option: TagOption) => (option.type === 'member' ? 'chat.tagMembers' : option.customer.kind === 'CLIENT' ? 'chat.tagClients' : 'chat.tagLeads')

export type TagOption = { type: 'member'; member: ChatMember } | { type: 'customer'; customer: CustomerCard }

/**
 * What "@" offers above the message box: the group's members, then the leads and clients the writer
 * may see (decided 22/12/2026, owner). The box keeps the focus; arrow keys move `active`.
 */
export function TagOptions({ id, options, active, hint, onChoose }: { id: string; options: TagOption[]; active: number; /** Said when there is nothing to list yet. */ hint: string | null; onChoose: (option: TagOption) => void }) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [active])
  return (
    <div ref={list} onMouseDown={(event) => event.preventDefault()} className="absolute bottom-full left-0 z-10 mb-1 max-h-80 w-full max-w-sm overflow-y-auto rounded-md border border-hairline bg-canvas py-1">
      <ul id={id} role="listbox" aria-label={t('chat.tagList')}>
        {options.map((option, index) => {
          const customer = option.type === 'customer' ? option.customer : null
          const look = customer && CUSTOMER_LOOK[customer.kind]
          const Icon = look?.icon ?? UserRound
          const startsGroup = index === 0 || groupOf(options[index - 1]) !== groupOf(option)
          return (
            <li key={customer ? `${customer.kind}:${customer.id}` : option.type === 'member' ? option.member.id : index} role="presentation">
              {startsGroup && (
                <p aria-hidden className={cn('px-3 pt-2 pb-1 text-[12px] leading-5 text-ink-meta', index > 0 && 'mt-1 border-t border-band')}>
                  {t(groupOf(option))}
                </p>
              )}
              <div id={`${id}-${index}`} role="option" aria-selected={index === active} onClick={() => onChoose(option)} className={cn('flex min-h-11 cursor-pointer items-center gap-3 px-3 py-1.5 text-caption', index === active ? 'bg-band-blue' : 'hover:bg-chrome')}>
                <span className={cn('flex size-8 flex-none items-center justify-center rounded-md', look?.tile ?? 'bg-band text-ink-meta')}>
                  <Icon aria-hidden size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">{customer?.name ?? (option.type === 'member' ? option.member.name : '')}</span>
                  {customer && (
                    <span className="block truncate text-[12px] leading-5 text-ink-meta tabular-nums">{[customer.phone, customer.agents.join(', ') || t('leads.unassigned')].filter(Boolean).join(' · ')}</span>
                  )}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
      {hint && <p className={cn('px-3 py-2 text-[12px] leading-5 text-ink-meta', options.length > 0 && 'border-t border-band')}>{hint}</p>}
    </div>
  )
}
