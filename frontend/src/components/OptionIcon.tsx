import { Ban, Plus } from 'lucide-react'
import { useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/shadcn/popover'
import { cn } from '@/lib/utils'
import { t, tDynamic } from '../i18n'
import { OPTION_ICONS } from '../lib/optionIcons'
import { Button } from './ui'

/** A list value's icon, or nothing when it has none (or one this version does not know). */
export function OptionIcon({ name, size = 14, className }: { name?: string | null; size?: number; className?: string }) {
  const Icon = name ? OPTION_ICONS[name] : undefined
  return Icon ? <Icon aria-hidden size={size} className={cn('flex-none', className)} /> : null
}

/** A label with its icon in front, for lists and cells. */
export function OptionLabel({ label, icon, className }: { label: string; icon?: string | null; className?: string }) {
  return (
    <span className={cn('inline-flex min-w-0 max-w-full items-center gap-1.5', className)}>
      <OptionIcon name={icon} className="text-ink-meta" />
      <span className="min-w-0 truncate">{label}</span>
    </span>
  )
}

/** Decided 29/11/2026: the director picks a value's icon from the fixed set, or takes it off. */
export function IconPicker({ value, label, disabled, onPick }: { value: string | null; label: string; disabled?: boolean; onPick: (icon: string | null) => void }) {
  const [open, setOpen] = useState(false)
  const pick = (icon: string | null) => {
    setOpen(false)
    if (icon !== value) onPick(icon)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="dashed" disabled={disabled} aria-label={t('catalog.iconFor', { label })} className="data-[state=open]:border-primary">
          <span aria-hidden className="flex">
            {value && OPTION_ICONS[value] ? <OptionIcon name={value} size={18} /> : <Plus size={16} className="text-ink-meta" />}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto border-hairline bg-canvas p-2">
        <div role="listbox" aria-label={t('catalog.iconFor', { label })} className="grid grid-cols-6 gap-1">
          {Object.keys(OPTION_ICONS).map((name) => (
            <button
              key={name}
              type="button"
              role="option"
              aria-selected={name === value}
              aria-label={tDynamic(`optionIcon.${name}`, name)}
              title={tDynamic(`optionIcon.${name}`, name)}
              onClick={() => pick(name)}
              className={cn('inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-ink-body transition-colors hover:bg-band-blue hover:text-primary', name === value && 'bg-band-blue text-primary')}
            >
              <OptionIcon name={name} size={18} />
            </button>
          ))}
        </div>
        <button type="button" onClick={() => pick(null)} disabled={!value} className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-caption text-ink-meta hover:bg-chrome disabled:cursor-not-allowed disabled:opacity-50">
          <Ban aria-hidden size={14} />
          {t('catalog.iconNone')}
        </button>
      </PopoverContent>
    </Popover>
  )
}
