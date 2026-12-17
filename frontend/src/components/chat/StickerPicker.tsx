import { Sticker as StickerIcon } from 'lucide-react'
import { useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/shadcn/popover'
import { t } from '../../i18n'
import { recentStickers, rememberSticker, STICKER_GROUPS, stickerLabel, stickerUrl } from '../../lib/stickers'
import type { Sticker } from '../../lib/stickers'
import { cn } from '../../lib/utils'

type Tab = 'recent' | keyof typeof STICKER_GROUPS

/**
 * Decided 18/12/2026 (owner): the sticker button beside "attach". Picking one sends it at once, as on
 * Facebook. The images load only when the picker first opens.
 */
export function StickerPicker({ onPick, disabled }: { onPick: (id: Sticker) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const [recent, setRecent] = useState<Sticker[]>([])
  const [tab, setTab] = useState<Tab>('work')
  const tabs: { value: Tab; label: string }[] = [
    ...(recent.length > 0 ? [{ value: 'recent' as const, label: t('sticker.recent') }] : []),
    { value: 'work', label: t('sticker.work') },
    { value: 'feelings', label: t('sticker.feelings') },
  ]
  const shown = tab === 'recent' ? recent : STICKER_GROUPS[tab]

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          const kept = recentStickers()
          setRecent(kept)
          setTab(kept.length > 0 ? 'recent' : 'work')
        }
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={t('sticker.open')}
          title={t('sticker.open')}
          className="inline-flex size-11 flex-none cursor-pointer items-center justify-center rounded-md text-primary hover:bg-band-blue disabled:cursor-not-allowed disabled:opacity-50 data-[state=open]:bg-band-blue md:size-9"
        >
          <StickerIcon aria-hidden size={20} />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-[min(320px,calc(100vw-1rem))] p-0">
        <div role="tablist" aria-label={t('sticker.open')} className="flex gap-1 border-b border-band p-1.5">
          {tabs.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={tab === item.value}
              onClick={() => setTab(item.value)}
              className={cn('cursor-pointer rounded-md px-2.5 py-1 text-caption', tab === item.value ? 'bg-band-blue text-primary-deep' : 'text-ink-meta hover:bg-chrome hover:text-ink')}
            >
              {item.label}
            </button>
          ))}
        </div>
        <ul role="tabpanel" className="grid max-h-64 grid-cols-4 gap-1 overflow-y-auto p-2">
          {shown.map((id) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => {
                  rememberSticker(id)
                  setOpen(false)
                  onPick(id)
                }}
                aria-label={t('sticker.send', { name: stickerLabel(id) })}
                className="flex w-full cursor-pointer flex-col items-center gap-0.5 rounded-md p-1 hover:bg-chrome"
              >
                <img src={stickerUrl(id)} alt="" width={48} height={48} decoding="async" className="size-12 transition-transform duration-200 ease-out hover:scale-110 motion-reduce:transition-none" />
                <span className="line-clamp-2 min-h-8 w-full text-center text-xs leading-4 text-ink-meta">{stickerLabel(id)}</span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
