import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowRight, ContactRound, CornerDownLeft, IdCard, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/shadcn/command'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/shadcn/dialog'
import { t } from '../i18n'
import { normalizeName } from '../lib/agentTree'
import { api } from '../lib/api'
import { NAV_ITEMS, QUICK_ACTIONS, canUseClients, canUseLeads } from '../lib/nav'
import type { ClientRow, LeadRow, Me, Page } from '../lib/types'
import { Spinner } from './ui'

const SHOWN = 5
/** Typing settles for this long before the server is asked, so each key does not send a request. */
const SETTLE_MS = 150

function useSettled(value: string): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), SETTLE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [value])
  return settled
}

/** The part of `text` that matches the search, bold; accents and case do not matter (DATA-5). */
/** Accents and case folded one character at a time, so positions match the original text. */
const fold = (value: string) => [...value.normalize('NFC')].map((char) => char.normalize('NFD').replace(/\p{Mark}/gu, '').replace(/đ/gi, 'd').toUpperCase().slice(0, 1) || char).join('')

function Marked({ text: raw, query }: { text: string; query: string }) {
  const text = raw.normalize('NFC')
  const wanted = fold(query.trim())
  const at = wanted ? fold(text).indexOf(wanted) : -1
  if (at < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent font-semibold text-primary-deep">{text.slice(at, at + wanted.length)}</mark>
      {text.slice(at + wanted.length)}
    </>
  )
}

/**
 * Decided 30/11/2026: one search in the header for the screens a person may open and for their
 * customers (clients and leads), results appearing as they type. The API decides what each person
 * finds (CUS-8, LEAD scope); a number only finds a customer whose phone they may see (rule 3).
 * Ctrl / ⌘ + K opens it anywhere. Decided 03/12/2026: it also lists the quick adds (`QUICK_ACTIONS`).
 */
export function GlobalSearch({
  me,
  fluid = false,
}: {
  me: Me
  /** Layout A (decided 16/12/2026, owner): the box takes the room the header has left, up to 320 px. */
  fluid?: boolean
}) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const query = useSettled(text.trim())
  const remote = query.length >= 2
  const clientsOn = canUseClients(me)
  const leadsOn = canUseLeads(me)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((current) => !current)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const clients = useQuery({
    queryKey: ['globalSearch', 'clients', query],
    queryFn: ({ signal }) => api.get<Page<ClientRow>>('/clients', { q: query, page: 1, pageSize: SHOWN }, { signal }),
    enabled: open && remote && clientsOn,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
  const leads = useQuery({
    queryKey: ['globalSearch', 'leads', query],
    queryFn: ({ signal }) => api.get<Page<LeadRow>>('/leads', { q: query, page: 1, pageSize: SHOWN }, { signal }),
    enabled: open && remote && leadsOn,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })

  const wanted = normalizeName(text.trim())
  const screens = NAV_ITEMS.filter((item) => item.visible(me))
    .filter((item) => !wanted || normalizeName(t(item.label)).includes(wanted) || (item.group && normalizeName(t(item.group)).includes(wanted)))
    .slice(0, wanted ? 8 : 6)
  const quickActions = QUICK_ACTIONS.filter((action) => action.visible(me)).filter((action) => !wanted || normalizeName(t(action.label)).includes(wanted))
  const clientItems = remote && clientsOn ? (clients.data?.items ?? []) : []
  const leadItems = remote && leadsOn ? (leads.data?.items ?? []) : []
  const searching = remote && ((clientsOn && clients.isFetching) || (leadsOn && leads.isFetching))

  const go = (to: string) => {
    setOpen(false)
    setText('')
    navigate(to)
  }

  return (
    <>
      {/* Looks like a field, so people know they can type; on phones an icon */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('search.open')}
        className={`flex h-9 cursor-pointer items-center justify-center gap-2 rounded-md border border-ink/15 bg-canvas text-caption text-ink/40 transition-colors duration-200 ease-out hover:border-primary/70 motion-reduce:transition-none sm:justify-start sm:px-3 ${
          fluid ? 'w-9 min-w-9 flex-none sm:w-auto sm:flex-1 sm:max-w-80' : 'w-9 flex-none sm:w-40 xl:w-56 2xl:w-80'
        }`}
      >
        <Search aria-hidden size={16} className="flex-none text-ink/45" />
        <span className="hidden min-w-0 flex-1 truncate text-left sm:inline">{t('search.placeholder')}</span>
        <kbd className={`hidden flex-none rounded-sm border border-band bg-chrome px-1.5 font-sans text-[12px] text-ink-meta ${fluid ? 'xl:inline' : 'sm:inline'}`}>{t('search.shortcut')}</kbd>
      </button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) setText('')
        }}
      >
        <DialogContent showCloseButton={false} className="top-[12dvh] w-[calc(100%-2rem)] translate-y-0 overflow-hidden border-hairline bg-canvas p-0 text-ink-body sm:max-w-2xl">
          <DialogTitle className="sr-only">{t('search.title')}</DialogTitle>
          <DialogDescription className="sr-only">{t('search.description')}</DialogDescription>
          {/* The server already searched; the list shows its answer as it is */}
          <Command shouldFilter={false} className="bg-canvas [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-caption [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-meta">
            <div className="relative [&_[data-slot=command-input-wrapper]]:h-13 [&_[data-slot=command-input-wrapper]]:border-band [&_[data-slot=command-input-wrapper]]:px-4">
              <CommandInput value={text} onValueChange={setText} placeholder={t('search.placeholder')} className="text-link text-ink placeholder:text-ink/30" />
              {searching && (
                <span className="absolute top-1/2 right-4 -translate-y-1/2">
                  <Spinner />
                </span>
              )}
            </div>
            <CommandList className="max-h-[min(60dvh,480px)] py-1">
              {(!remote || (!searching && clientItems.length === 0 && leadItems.length === 0)) && screens.length === 0 && quickActions.length === 0 && (
                <CommandEmpty className="px-4 py-8 text-center text-caption text-ink-meta">{remote ? t('search.nothing', { text: query }) : t('search.typeMore')}</CommandEmpty>
              )}

              {quickActions.length > 0 && (
                <CommandGroup heading={t('search.quickAdd')}>
                  {quickActions.map((action) => (
                    <CommandItem key={action.to} value={`quick:${action.to}`} onSelect={() => go(action.to)} className="cursor-pointer gap-3 rounded-md px-3 py-2.5 text-caption data-[selected=true]:bg-band-blue data-[selected=true]:text-primary-deep">
                      <action.icon aria-hidden size={18} className="flex-none text-ink-meta" />
                      <span className="min-w-0 flex-1 truncate">
                        <Marked text={t(action.label)} query={text} />
                      </span>
                      <Plus aria-hidden size={14} className="flex-none text-primary" />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}

              {screens.length > 0 && (
                <CommandGroup heading={t('search.screens')}>
                  {screens.map((item) => (
                    <CommandItem key={item.to} value={`screen:${item.to}`} onSelect={() => go(item.to)} className="cursor-pointer gap-3 rounded-md px-3 py-2.5 text-caption data-[selected=true]:bg-band-blue data-[selected=true]:text-primary-deep">
                      <item.icon aria-hidden size={18} className="flex-none text-ink-meta" />
                      <span className="min-w-0 flex-1 truncate">
                        <Marked text={t(item.label)} query={text} />
                      </span>
                      {item.group && <span className="flex-none text-ink-meta">{t(item.group)}</span>}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}

              {clientItems.length > 0 && (
                <CommandGroup heading={t('search.clients')}>
                  {clientItems.map((client) => (
                    <CommandItem key={client.id} value={`client:${client.id}`} onSelect={() => go(`/clients/${client.id}`)} className="cursor-pointer gap-3 rounded-md px-3 py-2.5 text-caption data-[selected=true]:bg-band-blue">
                      <IdCard aria-hidden size={18} className="flex-none text-ink-meta" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-ink">
                          <Marked text={client.name} query={query} />
                        </span>
                        <span className="block truncate text-ink-meta">
                          {[client.phone, client.policies.map((policy) => policy.policyNo).slice(0, 3).join(', '), client.tier].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <CornerDownLeft aria-hidden size={14} className="flex-none text-ink/30" />
                    </CommandItem>
                  ))}
                  {(clients.data?.total ?? 0) > SHOWN && (
                    <CommandItem value="client:all" onSelect={() => go(`/clients?q=${encodeURIComponent(query)}`)} className="cursor-pointer gap-2 rounded-md px-3 py-2 text-caption text-primary data-[selected=true]:bg-band-blue">
                      <ArrowRight aria-hidden size={14} />
                      {t('search.allClients', { count: clients.data?.total ?? 0 })}
                    </CommandItem>
                  )}
                </CommandGroup>
              )}

              {leadItems.length > 0 && (
                <CommandGroup heading={t('search.leads')}>
                  {leadItems.map((lead) => (
                    <CommandItem key={lead.id} value={`lead:${lead.id}`} onSelect={() => go(`/leads/${lead.id}`)} className="cursor-pointer gap-3 rounded-md px-3 py-2.5 text-caption data-[selected=true]:bg-band-blue">
                      <ContactRound aria-hidden size={18} className="flex-none text-ink-meta" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-ink">
                          <Marked text={lead.fullName} query={query} />
                        </span>
                        <span className="block truncate text-ink-meta">{[lead.phone, lead.source, lead.agentName].filter(Boolean).join(' · ')}</span>
                      </span>
                      <CornerDownLeft aria-hidden size={14} className="flex-none text-ink/30" />
                    </CommandItem>
                  ))}
                  {(leads.data?.total ?? 0) > SHOWN && (
                    <CommandItem value="lead:all" onSelect={() => go(`/leads?q=${encodeURIComponent(query)}`)} className="cursor-pointer gap-2 rounded-md px-3 py-2 text-caption text-primary data-[selected=true]:bg-band-blue">
                      <ArrowRight aria-hidden size={14} />
                      {t('search.allLeads', { count: leads.data?.total ?? 0 })}
                    </CommandItem>
                  )}
                </CommandGroup>
              )}
            </CommandList>
            <div className="flex items-center gap-4 border-t border-band px-4 py-2 text-[12px] text-ink-meta">
              <span>{t('search.hintMove')}</span>
              <span>{t('search.hintOpen')}</span>
              <span>{t('search.hintClose')}</span>
            </div>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  )
}
