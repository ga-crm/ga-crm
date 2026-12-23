import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, ExternalLink, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { DataTable } from '../components/DataTable'
import { SheetProblemsDialog } from '../components/SheetSyncWarning'
import { Alert, Badge, Button, ConfirmDialog, Container, Field, FormError, Input, LinkButton, Notice, PageHeader, Panel, Select, Spinner, Switch } from '../components/ui'
import type { BadgeTone } from '../components/ui'
import { formatDateTime, t } from '../i18n'
import type { MessageKey } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { agentChoicesOf, dismissSheetWarning, inTrouble, mappingOf, nextStep, sheetApi, sheetFailure, useSheetWarning } from '../lib/googleSheet'
import type { SheetKind, SheetLink, SheetLinkStatus, SheetMapping, SheetRead, SheetState } from '../lib/googleSheet'
import type { LeadColumn } from '../lib/leadImport'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { useAfterSheetRun } from '../lib/useAfterSheetRun'
import { useUrlState } from '../lib/useUrlState'

const STATUS_TONES: Record<SheetLinkStatus, BadgeTone> = { IDLE: 'muted', CHECKED: 'info', OK: 'success', BLOCKED: 'danger', FAILED: 'danger' }
const NOT_MAPPED = ''

/** What each sheet's page says of its own data. */
const TEXTS = {
  LEADS: { title: 'nav.googleSheet', hint: 'googleSheet.hint', rules: ['googleSheet.rule1', 'googleSheet.rule2', 'googleSheet.rule3', 'googleSheet.rule4', 'googleSheet.rule5', 'googleSheet.rule6'], agentHint: 'googleSheet.leadAgentHint', noAgent: 'leads.unassigned' },
  CLIENTS: {
    title: 'nav.clientGoogleSheet',
    hint: 'googleSheet.clientHint',
    rules: ['googleSheet.rule1', 'googleSheet.clientRule1', 'googleSheet.clientRule2', 'googleSheet.clientRule3', 'googleSheet.clientRule4', 'googleSheet.clientRule5', 'googleSheet.rule3', 'googleSheet.rule6'],
    agentHint: 'googleSheet.clientAgentHint',
    noAgent: 'googleSheet.pickAgent',
  },
} satisfies Record<SheetKind, { title: MessageKey; hint: MessageKey; rules: MessageKey[]; agentHint: MessageKey; noAgent: MessageKey }>

export const LeadGoogleSheetPage = () => <GoogleSheetPage kind="LEADS" />
/** Decided 24/12/2026 (owner): the GA's clients and policies, each row to the agent it names. */
export const ClientGoogleSheetPage = () => <GoogleSheetPage kind="CLIENTS" />

/** Decided 23/12/2026 (owner): records flow from the GA's Google Sheet, all or nothing while it has problems. */
function GoogleSheetPage({ kind }: { kind: SheetKind }) {
  const texts = TEXTS[kind]
  const url = useUrlState()
  const state = useQuery(queries.googleSheet(kind))
  const link = state.data?.link ?? null
  const editing = url.oneOf('edit', ['1']) === '1'
  const [asked, setAsked] = useState(false)
  const fresh = useSheetWarning(link)

  const header = <PageHeader title={t(texts.title)} subtitle={t(texts.hint)} />
  if (state.isPending) return <Spinner />
  if (state.isError)
    return (
      <>
        {header}
        <Container>
          <Alert>{errorMessage(state.error)}</Alert>
        </Container>
      </>
    )
  const { email } = state.data
  const showSetup = !!email && (!link || editing)
  return (
    <>
      {header}
      <Container className="space-y-3 pb-8">
        {!email && <Notice>{t('googleSheet.notReady')}</Notice>}
        {link && <LinkPanel link={link} editing={editing} onEdit={() => url.set({ edit: editing ? null : '1' })} onProblems={() => setAsked(true)} />}
        {showSetup && (
          <Setup
            key={link ? 'edit' : 'new'}
            kind={kind}
            email={email}
            saved={link}
            onSaved={(next) => {
              url.set({ edit: null })
              setAsked(inTrouble(next))
            }}
          />
        )}
        <Panel>
          <h2 className="text-subhead text-ink">{t('googleSheet.rulesTitle')}</h2>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-caption text-ink-list">
            {texts.rules.map((rule) => (
              <li key={rule}>{t(rule)}</li>
            ))}
          </ul>
        </Panel>
      </Container>
      {inTrouble(link) && (
        <SheetProblemsDialog
          link={link}
          open={asked || fresh}
          onClose={() => {
            setAsked(false)
            dismissSheetWarning(link)
          }}
        />
      )}
    </>
  )
}

function LinkPanel({ link, editing, onEdit, onProblems }: { link: SheetLink; editing: boolean; onEdit: () => void; onProblems: () => void }) {
  const { kind } = link
  const afterRun = useAfterSheetRun(kind)
  const queryClient = useQueryClient()
  const [unlinking, setUnlinking] = useState(false)
  const failed = (error: unknown) => toast.error(t('toast.sheetFailed'), errorMessage(error))
  const run = useMutation({
    mutationFn: (checkOnly: boolean) => api.post<SheetState>(`${sheetApi(kind)}/run`, { checkOnly }),
    onSuccess: async (state) => {
      const kept = state.link?.keptTotal ?? 0
      await afterRun(state)
      if (state.link?.status === 'CHECKED') toast.success(t('toast.sheetChecked'), t('toast.sheetCheckedDetail'))
      else if (inTrouble(state.link)) onProblems()
      else if (kept > 0) toast.warning(t('toast.sheetSynced'), t('googleSheet.kept', { count: kept }))
      else toast.success(t('toast.sheetSynced'), t('toast.sheetSyncedDetail', { title: link.title }))
    },
    onError: failed,
  })
  const enable = useMutation({
    mutationFn: (enabled: boolean) => api.put<SheetState>(`${sheetApi(kind)}/enabled`, { enabled }),
    onSuccess: (state, enabled) => {
      queryClient.setQueryData(queries.googleSheet(kind).queryKey, state)
      if (enabled) toast.success(t('toast.sheetAutoOn'), t('toast.sheetAutoOnDetail'))
      else toast.info(t('toast.sheetAutoOff'), t('googleSheet.autoOff'))
    },
    onError: failed,
  })
  const unlink = useMutation({
    mutationFn: () => api.delete(sheetApi(kind)),
    onSuccess: async () => {
      setUnlinking(false)
      await queryClient.invalidateQueries({ queryKey: keys.googleSheet })
      toast.info(t('toast.sheetUnlinked', { title: link.title }))
    },
  })
  const clearKept = useMutation({
    mutationFn: () => api.delete<SheetState>(`${sheetApi(kind)}/kept-rows`),
    onSuccess: (state) => queryClient.setQueryData(queries.googleSheet(kind).queryKey, state),
    onError: failed,
  })
  const busy = run.isPending || enable.isPending || link.running
  const facts: [string, string][] = [
    [t('googleSheet.lastRun'), link.lastRunAt ? formatDateTime(link.lastRunAt) : t('googleSheet.never')],
    [t('googleSheet.lastSuccess'), link.lastSuccessAt ? formatDateTime(link.lastSuccessAt) : t('googleSheet.never')],
    [t('googleSheet.owner'), link.ownerName],
  ]
  return (
    <Panel className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-subhead text-ink">{link.title}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-caption text-ink-meta">
            {link.tabName}
            <Badge tone={STATUS_TONES[link.status]}>{t(`googleSheet.status.${link.status}`)}</Badge>
          </p>
        </div>
        <LinkButton href={link.link} newTab variant="secondary">
          <ExternalLink aria-hidden size={16} />
          {t('googleSheet.openSheet')}
        </LinkButton>
      </div>
      {inTrouble(link) && (
        <Alert>
          <p>{link.status === 'BLOCKED' ? `${t('googleSheet.blockedShort')} ${nextStep(link)}` : sheetFailure(link)}</p>
          {link.status === 'BLOCKED' && (
            <Button variant="secondary" className="mt-3" onClick={onProblems}>
              {t('googleSheet.showProblems')}
            </Button>
          )}
        </Alert>
      )}
      {link.keptTotal > 0 && (
        <Notice>
          <p>
            {t('googleSheet.kept', { count: link.keptTotal })} {t('googleSheet.keptHint')}
          </p>
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            {link.keptRows.map(({ row, url }) => (
              <a key={row} href={url} target="_blank" rel="noreferrer" className="underline">
                {t('googleSheet.keptRow', { row })}
              </a>
            ))}
            {link.keptTotal > link.keptRows.length && <span>{t('googleSheet.keptMore', { count: link.keptTotal - link.keptRows.length })}</span>}
          </p>
          <Button variant="secondary" className="mt-3" disabled={clearKept.isPending} onClick={() => clearKept.mutate()}>
            {t('googleSheet.keptHide')}
          </Button>
        </Notice>
      )}
      <dl className="grid gap-3 text-caption sm:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-ink-meta">{label}</dt>
            <dd className="text-ink-body">{value}</dd>
          </div>
        ))}
      </dl>
      <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-link text-ink-body md:min-h-9">
        <Switch checked={link.enabled} disabled={enable.isPending} onChange={(enabled) => enable.mutate(enabled)} />
        {t('googleSheet.auto')}
      </label>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => run.mutate(false)}>
          <RefreshCw aria-hidden size={16} />
          {run.isPending && run.variables === false ? t('googleSheet.syncing') : t('googleSheet.syncNow')}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => run.mutate(true)}>
          {run.isPending && run.variables ? t('googleSheet.checking') : t('googleSheet.check')}
        </Button>
        {link.importId && (
          <LinkButton to={`/imports/${link.importId}`} variant="secondary">
            {t('googleSheet.lastImport')}
          </LinkButton>
        )}
        <Button variant="secondary" onClick={onEdit}>
          {editing ? t('common.cancel') : t('googleSheet.edit')}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => setUnlinking(true)}>
          {t('googleSheet.unlink')}
        </Button>
      </div>
      <ConfirmDialog
        danger
        title={t('googleSheet.unlinkTitle')}
        message={unlinking ? t('googleSheet.unlinkText', { title: link.title }) : null}
        pending={unlink.isPending}
        error={unlink.isError ? errorMessage(unlink.error) : undefined}
        onConfirm={() => unlink.mutate()}
        onClose={() => setUnlinking(false)}
      />
    </Panel>
  )
}

interface ReadRequest {
  tabId?: number
  headerRow?: number
  agentColumn?: number
}

/** Share, paste the link, check the columns: the same mapping as a lead file (IMP-23, IMP-24). */
function Setup({ kind, email, saved, onSaved }: { kind: SheetKind; email: string; saved: SheetLink | null; onSaved: (link: SheetLink | null) => void }) {
  const texts = TEXTS[kind]
  const afterRun = useAfterSheetRun(kind)
  const setup = useQuery(queries.googleSheetSetup(kind))
  const [link, setLink] = useState(saved?.link ?? '')
  const [read, setRead] = useState<SheetRead | null>(null)
  const [mapping, setMapping] = useState<SheetMapping>({})
  const [agents, setAgents] = useState<Record<string, string>>({})
  const columns = setup.data?.columns ?? []
  const missing = columns.filter((column) => column.required && mapping[column.field] === undefined)

  // A client or policy always belongs to someone; a lead may wait for its agent
  const nobody = kind === 'CLIENTS' && read && mapping.agentValue !== undefined ? read.agents.filter(({ value }) => !agents[value]) : []

  const reading = useMutation({
    mutationFn: (request: ReadRequest) => api.post<SheetRead>(`${sheetApi(kind)}/read`, { link: link.trim(), ...request }),
    onSuccess: (next, request) => {
      setRead(next)
      setAgents((picked) => agentChoicesOf(next, picked, saved))
      // Another agent column keeps the rest of the mapping; another tab or header row starts it over
      if (request.agentColumn === undefined) setMapping(mappingOf(next, saved?.headerRow === next.headerRow ? saved : null))
    },
  })
  const save = useMutation({
    mutationFn: async (from: SheetRead) => {
      await api.put(sheetApi(kind), {
        link: link.trim(),
        tabId: from.tabId,
        headerRow: from.headerRow,
        columns: Object.entries(mapping).map(([field, index]) => ({ field, index })),
        agents: mapping.agentValue === undefined ? [] : from.agents.map(({ value }) => ({ value, agentCode: agents[value] || null })),
      })
      return api.post<SheetState>(`${sheetApi(kind)}/run`, { checkOnly: true })
    },
    onSuccess: async (state) => {
      await afterRun(state)
      if (inTrouble(state.link)) toast.warning(t('toast.sheetSaved'), t('googleSheet.blockedTitle'))
      else toast.success(t('toast.sheetSaved'), t('toast.sheetCheckedDetail'))
      onSaved(state.link)
    },
  })
  const busy = reading.isPending || save.isPending

  const map = (field: string, value: string) => {
    const next = { ...mapping }
    if (value === NOT_MAPPED) delete next[field]
    else next[field] = Number(value)
    setMapping(next)
    if (field === 'agentValue' && read && value !== NOT_MAPPED) reading.mutate({ tabId: read.tabId, headerRow: read.headerRow, agentColumn: Number(value) })
  }

  return (
    <>
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel>
          <h2 className="text-subhead text-ink">{t('googleSheet.shareTitle')}</h2>
          <p className="mt-2 mb-3 text-caption text-ink-list">{t('googleSheet.shareHint')}</p>
          <div className="flex gap-2">
            <Input readOnly value={email} aria-label={t('googleSheet.email')} onFocus={(event) => event.target.select()} />
            <Button variant="secondary" className="flex-none" onClick={() => void navigator.clipboard.writeText(email).then(() => toast.info(t('toast.emailCopied')))}>
              <Copy aria-hidden size={16} />
              {t('common.copy')}
            </Button>
          </div>
        </Panel>
        <Panel>
          <h2 className="mb-2 text-subhead text-ink">{t('googleSheet.linkTitle')}</h2>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (link.trim() && !busy) reading.mutate({})
            }}
          >
            <Field label={t('googleSheet.link')} htmlFor="google-sheet-link" required error={reading.isError ? errorMessage(reading.error) : undefined}>
              <Input
                id="google-sheet-link"
                value={link}
                maxLength={500}
                placeholder={t('googleSheet.linkPlaceholder')}
                aria-invalid={reading.isError}
                onChange={(event) => {
                  setLink(event.target.value)
                  // What was read belongs to the link before
                  setRead(null)
                }}
              />
            </Field>
            <Button type="submit" disabled={busy || !link.trim()}>
              {reading.isPending ? t('googleSheet.reading') : t('googleSheet.read')}
            </Button>
          </form>
        </Panel>
      </div>
      {read && (
        <Panel className="space-y-4">
          <div>
            <h2 className="text-subhead text-ink">{t('googleSheet.mapTitle')}</h2>
            <p className="mt-1 text-caption text-ink-meta">{t('googleSheet.mapHint')}</p>
          </div>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Field label={t('googleSheet.tab')} htmlFor="google-sheet-tab">
              <Select id="google-sheet-tab" value={read.tabId} disabled={busy} onChange={(event) => reading.mutate({ tabId: Number(event.target.value) })}>
                {read.tabs.map((tab) => (
                  <option key={tab.id} value={tab.id}>
                    {tab.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('leadImport.headerRow')} htmlFor="google-sheet-header">
              <Select id="google-sheet-header" value={read.headerRow} disabled={busy} onChange={(event) => reading.mutate({ tabId: read.tabId, headerRow: Number(event.target.value) })}>
                {read.rows.map((row) => (
                  <option key={row.row} value={row.row}>
                    {t('leadImport.rowOption', { row: row.row, text: row.text })}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <DataTable<LeadColumn>
            rows={columns}
            rowKey="field"
            minWidth={520}
            fill={false}
            columns={[
              {
                key: 'field',
                title: t('leadImport.field'),
                width: 260,
                ellipsis: true,
                render: (_value, column) => (
                  <>
                    {column.header}
                    {column.required && (
                      <span aria-hidden className="ml-0.5 text-alert">
                        *
                      </span>
                    )}
                  </>
                ),
              },
              {
                key: 'sheetColumn',
                title: t('googleSheet.sheetColumn'),
                width: 260,
                render: (_value, column) => (
                  <Select aria-label={column.header} value={mapping[column.field] ?? NOT_MAPPED} disabled={busy} onChange={(event) => map(column.field, event.target.value)}>
                    <option value={NOT_MAPPED}>{t('leadImport.notMapped')}</option>
                    {read.headers.map(({ index, header }) => (
                      <option key={index} value={index} disabled={mapping[column.field] !== index && Object.values(mapping).includes(index)}>
                        {header}
                      </option>
                    ))}
                  </Select>
                ),
              },
            ]}
          />
          {mapping.agentValue !== undefined && read.agents.length > 0 && (
            <section>
              <h3 className="mb-1 text-subhead text-ink">{t('leadImport.agentSection')}</h3>
              <p className="mb-3 text-caption text-ink-meta">{t(texts.agentHint)}</p>
              <ul className="grid gap-x-6 gap-y-2 md:grid-cols-2">
                {read.agents.map(({ value }) => (
                  <li key={value} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-3 text-caption">
                    <span title={value} className="truncate text-ink-body">
                      {value}
                    </span>
                    <Select aria-label={value} value={agents[value] ?? NOT_MAPPED} disabled={busy} onChange={(event) => setAgents((current) => ({ ...current, [value]: event.target.value }))}>
                      <option value={NOT_MAPPED}>{t(texts.noAgent)}</option>
                      {setup.data?.agents.map((agent) => (
                        <option key={agent.agentCode} value={agent.agentCode}>
                          {agent.name} ({agent.agentCode})
                        </option>
                      ))}
                    </Select>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {missing.length > 0 && <Notice>{t('leadImport.missing', { columns: missing.map((column) => column.header).join(', ') })}</Notice>}
          {nobody.length > 0 && <Notice>{t('googleSheet.agentsMissing', { names: nobody.map(({ value }) => value).join(', ') })}</Notice>}
          <div>
            <FormError message={save.isError ? errorMessage(save.error) : undefined} />
            <Button disabled={busy || !setup.data || missing.length > 0 || nobody.length > 0} onClick={() => save.mutate(read)}>
              {save.isPending ? t('googleSheet.checking') : t('googleSheet.saveCheck')}
            </Button>
          </div>
        </Panel>
      )}
    </>
  )
}
