import { ChevronRight } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { t } from '../i18n'
import type { MessageKey } from '../i18n'

/** A card that opens a screen: the Settings page, and "Nhập dữ liệu". `hue` colours its icon as the sidebar does. */
export function ScreenCard({ to, label, description, icon: Icon, chunk, hue }: { to: string; label: MessageKey; description: MessageKey; icon: LucideIcon; chunk?: () => Promise<unknown>; hue?: string }) {
  return (
    <Link
      to={to}
      onPointerEnter={() => void chunk?.()}
      style={hue ? ({ '--hue': hue } as CSSProperties) : undefined}
      className="group flex h-full min-h-24 items-start gap-4 rounded-lg border border-band bg-canvas p-5 transition-colors duration-200 ease-out hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
    >
      <span className={cn('flex size-10 flex-none items-center justify-center rounded-md', hue ? 'dialog-tile' : 'bg-chrome text-ink-body group-hover:bg-band')}>
        <Icon aria-hidden size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-subhead text-ink">{t(label)}</span>
        <span className="mt-1 block text-caption text-ink-meta">{t(description)}</span>
      </span>
      <ChevronRight aria-hidden size={18} className="mt-1 flex-none text-ink-meta group-hover:text-primary" />
    </Link>
  )
}
