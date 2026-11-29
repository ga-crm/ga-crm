import { useMutation } from '@tanstack/react-query'
import { MessageCircle, Phone, SendHorizontal, Users } from 'lucide-react'
import { useState } from 'react'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { toast } from '../lib/toast'
import { cn } from '@/lib/utils'
import { Button, FormError, Segmented } from './ui'


const CONTACT_CHIPS = [
  {
    type: 'CALL',
    icon: Phone,
    label: 'leads.contactCall',
    save: 'leads.saveCall',
  },
  {
    type: 'ZALO',
    icon: MessageCircle,
    label: 'leads.contactZalo',
    save: 'leads.saveZalo',
  },
  {
    type: 'MEETING',
    icon: Users,
    label: 'leads.contactMeeting',
    save: 'leads.saveMeeting',
  },
] as const

/**
 * NOTE-3: one box, with three chips that turn the note into a contact. `path` is the lead or the
 * client (NOTE-5), which both take `/notes` and `/activities`. Decided 29/11/2026: it reads like a
 * chat box, the chips and the send button inside its frame; Ctrl / ⌘ + Enter sends.
 */
export function NoteComposer({ path, onSaved, notesOnly = false, className }: { path: string; onSaved: () => Promise<unknown>; /** A lead's supporter writes notes; recording a contact stays with whoever works the lead (26/11/2026). */ notesOnly?: boolean; className?: string }) {
  const [text, setText] = useState('')
  const [chip, setChip] = useState<(typeof CONTACT_CHIPS)[number] | null>(null)
  const add = useMutation({
    mutationFn: () => (chip ? api.post(`${path}/activities`, { type: chip.type, note: text.trim() }) : api.post(`${path}/notes`, { body: text.trim() })),
    onSuccess: async () => {
      await onSaved()
      toast.success(chip ? t('toast.contactSaved', { type: t(chip.label) }) : t('toast.noteAdded'))
      setText('')
      setChip(null)
    },
  })
  const send = () => {
    if (text.trim() && !add.isPending) add.mutate()
  }
  return (
    <div className={cn('mt-3', className)}>
      <div className="rounded-lg border border-ink/15 bg-canvas transition-colors duration-200 ease-out focus-within:border-primary hover:not-focus-within:border-primary/70 motion-reduce:transition-none">
      <textarea
        data-own-focus
        aria-label={t('leads.notes')}
        rows={2}
        maxLength={4000}
        placeholder={t('leads.notePlaceholder')}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            send()
          }
        }}
        className="block w-full resize-none bg-transparent px-3 pt-2.5 pb-1 text-link text-ink-body outline-none placeholder:text-ink/25 md:text-caption"
      />
      <div className="flex flex-wrap items-center gap-2 px-2 pb-2">
        {!notesOnly && (
        <Segmented
          label={t('leads.contactType')}
          value={chip?.type ?? null}
          onValueChange={(type) => setChip(CONTACT_CHIPS.find((item) => item.type === type) ?? null)}
          onClear={() => setChip(null)}
          options={CONTACT_CHIPS.map((item) => ({
            value: item.type,
            label: (
              <>
                <item.icon aria-hidden size={14} />
                {t(item.label)}
              </>
            ),
          }))}
        />
        )}
        <Button className="ml-auto" disabled={!text.trim() || add.isPending} onClick={send}>
          <SendHorizontal aria-hidden size={16} />
          {t(chip ? chip.save : 'leads.addNote')}
        </Button>
      </div>
      </div>
      {add.isError && <FormError message={errorMessage(add.error)} />}
    </div>
  )
}
