import { BadgeCheck, Check } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/shadcn/tooltip'
import { cn } from '@/lib/utils'
import { t } from '../i18n'
import type { MessageKey } from '../i18n'
import { TOOLTIP_CLASS } from './ui'

/** The basic facts a verified client has, in the order the tooltip lists them (hasBasicFacts in the API). */
const BASIC_FACTS: MessageKey[] = ['clients.verifyPhone', 'clients.verifyDob', 'clients.verifyGender', 'clients.verifyMarital', 'clients.verifyTier', 'clients.verifyAgent']

/**
 * Decided 29/11/2026, on the list too from 30/11/2026: a check by a client's name once every basic
 * fact is filled, the facts in a tooltip.
 */
export function VerifiedMark({ size = 22 }: { size?: number }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} role="img" aria-label={t('clients.verified')} className="inline-flex flex-none rounded-full text-primary">
          <BadgeCheck aria-hidden size={size} />
        </span>
      </TooltipTrigger>
      <TooltipContent className={cn(TOOLTIP_CLASS, 'max-w-xs')}>
        <p className="font-medium">{t('clients.verified')}</p>
        <ul className="mt-1 space-y-0.5">
          {BASIC_FACTS.map((key) => (
            <li key={key} className="flex items-center gap-1.5">
              <Check aria-hidden size={12} className="flex-none" />
              {t(key)}
            </li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  )
}
