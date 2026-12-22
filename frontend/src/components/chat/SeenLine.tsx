import { Check } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/shadcn/popover'
import { t } from '../../i18n'
import { seenSummary } from '../../lib/chat'
import type { ChatMember } from '../../lib/types'
import { ChatFace } from './ChatFace'

/** Faces beside the words; the rest are in the list. */
const MAX_FACES = 5

/**
 * Decided 22/12/2026 (owner): under one's last message, whether the others have seen it. Alone with
 * someone it says "Đã gửi", then their face and "Đã xem"; in a group it shows the faces of who has,
 * and pressing it lists their names.
 */
export function SeenLine({ others, group, seq }: { others: ChatMember[]; group: boolean; seq: number }) {
  const { seen, all } = seenSummary(others, seq)
  const line = 'mt-1 flex min-h-5 items-center justify-end gap-1 px-1 text-xs text-ink-meta'
  if (seen.length === 0)
    return (
      <p className={line}>
        <Check aria-hidden size={14} />
        {t('chat.sent')}
      </p>
    )
  const faces = seen.slice(0, MAX_FACES).map((member) => <ChatFace key={member.id} person={member} className="size-4 text-[8px]" />)
  if (!group)
    return (
      <p className={line}>
        {faces}
        {t('chat.seen')}
      </p>
    )
  return (
    <Popover>
      <PopoverTrigger className={`${line} cursor-pointer rounded-sm hover:text-ink-body hover:underline`}>
        {faces}
        {all ? t('chat.seenByAll') : t('chat.seenBy', { count: seen.length })}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-2">
        <p className="px-1 pb-1 text-caption text-ink-meta">{t('chat.seen')}</p>
        <ul className="max-h-60 overflow-y-auto">
          {seen.map((member) => (
            <li key={member.id} className="flex items-center gap-2 px-1 py-1 text-caption text-ink-body">
              <ChatFace person={member} className="size-6 text-[10px]" />
              <span className="min-w-0 truncate">{member.name}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
