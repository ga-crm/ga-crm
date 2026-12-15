import { ChevronDown } from 'lucide-react'
import { Children, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/shadcn/collapsible'
import { cn } from '@/lib/utils'
import { t } from '../i18n'
import { NotSet } from './ui'

/*
  The parts of a record page (a lead, a client): sections framed under their title, facts grouped
  under bands that fold away. Moved out of the lead page 16/12/2026 when the client page took the
  same layout (owner, client page layout A).
*/

/**
 * Decided 10/12/2026 (owner): a fact is its label over its value, two to a row in the side column;
 * `wide` gives a long one (an email, an address) the whole row.
 */
export function Fact({ label, value, wide = false }: { label: string; value?: ReactNode; wide?: boolean }) {
  return (
    <div className={cn('min-w-0', wide && 'col-span-2')}>
      <dt className="text-ink-meta">{label}</dt>
      <dd className="mt-0.5 break-words whitespace-pre-line text-ink-body">{value === null || value === undefined || value === '' ? <NotSet /> : value}</dd>
    </div>
  )
}

/**
 * Decided 10/12/2026 (owner): free text typed by people (progress, follow-ups, notes of a file) runs
 * the width of the panel under its label, and shows four lines with "Xem thêm" for the rest, so a
 * long entry never stretches the page.
 */
export function LongFact({ label, value }: { label: string; value?: string | null }) {
  const box = useRef<HTMLParagraphElement>(null)
  const [open, setOpen] = useState(false)
  const [cut, setCut] = useState(false)
  useLayoutEffect(() => {
    const element = box.current
    if (element && !open) setCut(element.scrollHeight > element.clientHeight + 1)
  }, [value, open])
  return (
    <div className="col-span-2 min-w-0">
      <dt className="text-ink-meta">{label}</dt>
      <dd className="mt-0.5 min-w-0">
        {value?.trim() ? (
          <>
            <p ref={box} className={cn('break-words whitespace-pre-line text-ink-body', !open && 'line-clamp-4')}>
              {value}
            </p>
            {(cut || open) && (
              <button type="button" className="mt-0.5 cursor-pointer text-caption text-primary hover:underline" aria-expanded={open} onClick={() => setOpen((shown) => !shown)}>
                {t(open ? 'common.showLess' : 'common.showMore')}
              </button>
            )}
          </>
        ) : (
          <NotSet />
        )}
      </dd>
    </div>
  )
}

/**
 * One group of facts under a band with its name, which folds the group away (decided 29/11/2026).
 * Every group starts open; a group with nothing in it is left out.
 */
export function FactGroup({ title, children }: { title: string; children: ReactNode }) {
  if (Children.toArray(children).length === 0) return null
  return (
    <Collapsible defaultOpen className="group/facts border-b border-band last:border-b-0">
      <h3>
        <CollapsibleTrigger className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 bg-chrome px-4 py-2.5 text-left text-link font-medium text-ink transition-colors duration-200 ease-out hover:text-primary group-data-[state=open]/facts:border-b group-data-[state=open]/facts:border-band motion-reduce:transition-none sm:px-5">
          {title}
          <ChevronDown aria-hidden size={18} className="flex-none text-ink-meta transition-transform duration-200 ease-out group-data-[state=closed]/facts:-rotate-90 motion-reduce:transition-none" />
        </CollapsibleTrigger>
      </h3>
      <CollapsibleContent asChild>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3 text-caption sm:px-5">{children}</dl>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** A section of the lead page: its title (and action) above, the content in a frame below. */
export function DetailPanel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
        <h2 className="text-subhead text-ink">{title}</h2>
        {action}
      </div>
      <div className="overflow-hidden rounded-lg border border-band bg-canvas">{children}</div>
    </section>
  )
}
