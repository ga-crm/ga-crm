import { useQueryClient } from '@tanstack/react-query'
import { Download, FileSpreadsheet, PencilLine } from 'lucide-react'
import { useState } from 'react'
import type { DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { hasPermission } from '../auth/access'
import { useMe } from '../auth/useMe'
import { Alert, Button, Container, Field, Input, Notice, PageHeader, LinkButton } from '../components/ui'
import { TemplatePreview } from '../components/TemplatePreview'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys } from '../lib/queries'
import { readContractFile } from '../lib/contractFile'
import type { ContractFile } from '../lib/contractFile'
import { parseWorkbook, pickCells, readWorkbook } from '../lib/spreadsheet'
import type { ImportPlan, ImportScope } from '../lib/types'

/**
 * Decided 30/11/2026: each "Dữ liệu" screen does one job and no two import the same data: leads (their
 * own page), clients and their policies (02-05), the agent tree (01), the agents' activities (07). The
 * API keeps to the scope it is sent; this screen sends only Success sheets, so the preview names the
 * ones another screen imports.
 */
const SCOPES: Record<
  ImportScope,
  {
    template: string
    sheets: readonly string[]
    title: 'imports.clientsTitle' | 'imports.agentsTitle' | 'imports.activitiesTitle'
    hint: 'imports.clientsHint' | 'imports.agentsHint' | 'imports.activitiesHint'
    /** The first two steps; the client template is the contract list, with no 00_README sheet. */
    steps: readonly ['imports.step1' | 'imports.clientsStep1', 'imports.step2' | 'imports.clientsStep2']
  }
> = {
  CLIENTS: { template: '/api/v1/clients/contracts/template.xlsx', sheets: ['02_Clients', '03_Policies', '04_Policy_Products', '05_Applications'], title: 'imports.clientsTitle', hint: 'imports.clientsHint', steps: ['imports.clientsStep1', 'imports.clientsStep2'] },
  AGENTS: { template: '/api/v1/imports/templates/AGENTS.xlsx', sheets: ['01_Agents'], title: 'imports.agentsTitle', hint: 'imports.agentsHint', steps: ['imports.step1', 'imports.step2'] },
  ACTIVITIES: { template: '/api/v1/imports/templates/ACTIVITIES.xlsx', sheets: ['07_Activities'], title: 'imports.activitiesTitle', hint: 'imports.activitiesHint', steps: ['imports.step1', 'imports.step2'] },
}
/** Every sheet of a Success workbook that some screen imports. */
const SUCCESS_SHEETS = Object.values(SCOPES).flatMap((config) => config.sheets.map((name) => name.toLowerCase()))
const MAX_SHEETS = 30 // CreateImportDto
const CHUNK_SIZE = 500 // Section 17.10
const MAX_FILE_BYTES = 25 * 1024 * 1024

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())

/** IMP-3: plan, send in chunks, check. Nothing is written until the next screen confirms it. */
export function ImportNewPage({ scope }: { scope: ImportScope }) {
  const config = SCOPES[scope]
  const { data: me } = useMe()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [snapshotDate, setSnapshotDate] = useState(today)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  // Decided 03/12/2026: the insurer's contract list, recognised as soon as the file is chosen
  const [contract, setContract] = useState<ContractFile | null>(null)

  const choose = (chosen: File | undefined) => {
    setError(null)
    setContract(null)
    if (!chosen) return
    if (!chosen.name.toLowerCase().endsWith('.xlsx')) {
      setFile(null)
      setError(t('imports.wrongType'))
      return
    }
    if (chosen.size > MAX_FILE_BYTES) {
      setFile(null)
      setError(t('imports.tooBig'))
      return
    }
    setFile(chosen)
    if (scope === 'CLIENTS')
      void chosen
        .arrayBuffer()
        .then((data) => {
          const found = readContractFile(readWorkbook(data))
          setContract(found)
          // Its "Ngày báo cáo" is the day the data is true on
          if (found?.reportDate) setSnapshotDate(found.reportDate)
        })
        .catch(() => setContract(null))
  }

  const run = async () => {
    if (!file) return
    setError(null)
    setProgress({ done: 0, total: 0 })
    let importId: string | null = null
    try {
      let sheets
      // Decided 03/12/2026: a contract list is one agent's file; the API checks its splits as such
      let agentFile: string | undefined
      try {
        const data = await file.arrayBuffer()
        // Decided 03/12/2026: a contract list goes in as the 02_Clients and 03_Policies it holds
        const found = scope === 'CLIENTS' ? readContractFile(readWorkbook(data)) : null
        agentFile = found?.agentCode ?? undefined
        sheets = found ? found.sheets : parseWorkbook(data)
      } catch {
        setError(t('imports.unreadable'))
        setProgress(null)
        return
      }
      // The Success sheets only: the API imports this screen's and reports the others as not part of it
      const wanted = config.sheets.map((name) => name.toLowerCase())
      const nameOf = (sheet: { name: string }) => sheet.name.trim().toLowerCase()
      if (!sheets.some((sheet) => wanted.includes(nameOf(sheet)))) {
        setError(t('imports.noSheetHere', { sheets: config.sheets.join(', ') }))
        setProgress(null)
        return
      }
      sheets = sheets.filter((sheet) => SUCCESS_SHEETS.includes(nameOf(sheet))).slice(0, MAX_SHEETS)

      const plan = await api.post<ImportPlan>('/imports', {
        fileName: file.name,
        snapshotDate,
        kind: 'SUCCESS',
        scope,
        agentFile,
        sheets: sheets.map(({ name, headers }) => ({ name, headers })),
      })
      importId = plan.id

      const work = plan.sheets
        .filter((sheet) => sheet.status === 'READY')
        .flatMap((sheet) => {
          const source = sheets.find((candidate) => candidate.name.trim().toLowerCase() === sheet.name.toLowerCase())
          // A row with data only in columns outside the template has nothing to send
          const rows = (source?.rows ?? []).map((row) => ({ r: row.r, c: pickCells(row, sheet.present) })).filter((row) => row.c.some((cell) => cell !== null))
          const chunks = []
          for (let start = 0; start < rows.length; start += CHUNK_SIZE) chunks.push({ sheet: sheet.name, rows: rows.slice(start, start + CHUNK_SIZE) })
          return chunks
        })

      const total = work.reduce((sum, chunk) => sum + chunk.rows.length, 0)
      let done = 0
      setProgress({ done, total })
      for (const chunk of work) {
        await api.post(`/imports/${plan.id}/rows`, chunk)
        done += chunk.rows.length
        setProgress({ done, total })
      }

      await api.post(`/imports/${plan.id}/validate`)
      await queryClient.invalidateQueries({ queryKey: keys.imports })
      navigate(`/imports/${plan.id}`, { replace: true })
    } catch (failure) {
      setError(errorMessage(failure))
      setProgress(null)
      // Half-sent rows must not wait around as an open import
      if (importId) await api.post(`/imports/${importId}/cancel`).catch(() => undefined)
    }
  }

  const running = progress !== null
  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    if (!running) choose(event.dataTransfer.files[0])
  }

  return (
    <>
      <PageHeader title={t(config.title)} subtitle={t(config.hint)} />
      <Container className="grid gap-6 pb-8 lg:grid-cols-2">
        <section className="rounded-lg border border-band bg-canvas p-5">
          <h2 className="text-subhead text-ink">{t('imports.optionFile')}</h2>
          <ol className="mt-3 mb-4 list-decimal space-y-1 pl-5 text-caption text-ink-list">
            <li>{t(config.steps[0])}</li>
            <li>{t(config.steps[1])}</li>
            <li>{t('imports.step3')}</li>
          </ol>
          <span className="flex flex-col gap-2 sm:flex-row">
            <LinkButton href={config.template} download variant="secondary">
              <Download aria-hidden size={16} />
              {t('imports.downloadTemplate')}
            </LinkButton>
            <TemplatePreview url={config.template} />
          </span>

          <label
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`mt-5 flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center ${dragging ? 'border-primary bg-band-blue' : 'border-hairline bg-canvas'}`}
          >
            <FileSpreadsheet aria-hidden size={28} className="text-ink-meta" />
            <span className="max-w-full truncate text-link text-ink-body">{file ? file.name : t('imports.dropHint')}</span>
            <span className="text-caption text-ink-meta">{t('imports.fileRules')}</span>
            <input type="file" accept=".xlsx" className="sr-only" disabled={running} aria-label={t('imports.chooseFile')} onChange={(event) => choose(event.target.files?.[0])} />
          </label>

          {contract && (
            <div className="mt-4">
              <Notice>
                {t('imports.contractFile', { policies: contract.policies, agent: contract.agentCode ? `${contract.agentCode}${contract.agentName ? ` - ${contract.agentName}` : ''}` : t('imports.contractNoAgent') })}
                {contract.stated !== null && contract.stated !== contract.policies && ` ${t('imports.contractCountDiffers', { stated: contract.stated })}`}
              </Notice>
            </div>
          )}
          <div className="mt-4 max-w-xs">
            <Field label={t('imports.snapshotDate')} htmlFor="snapshot-date" required>
              <Input id="snapshot-date" type="date" value={snapshotDate} disabled={running} onChange={(event) => setSnapshotDate(event.target.value)} />
            </Field>
          </div>

          {error && <Alert className="mb-3">{error}</Alert>}
          {progress && (
            <div className="mb-3" role="status">
              <div className="h-1.5 overflow-hidden rounded-sm bg-band">
                <div className="h-full bg-primary transition-[width] duration-150 motion-reduce:transition-none" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
              </div>
              <p className="mt-1 text-caption text-ink-meta">{t('imports.progress', { done: progress.done, total: progress.total })}</p>
            </div>
          )}
          <Button disabled={!file || !snapshotDate || running} onClick={() => void run()}>
            {running ? t('imports.checking') : t('imports.check')}
          </Button>
        </section>

        {scope === 'CLIENTS' ? (
          <section className="rounded-lg border border-band bg-canvas p-5">
            <h2 className="text-subhead text-ink">{t('imports.optionManualClient')}</h2>
            <p className="mt-3 mb-4 text-caption text-ink-list">{t('imports.manualClientHint')}</p>
            <LinkButton to="/clients?create=1" variant="secondary">
              <PencilLine aria-hidden size={16} />
              {t('clients.add')}
            </LinkButton>
          </section>
        ) : scope === 'AGENTS' ? (
          <section className="rounded-lg border border-band bg-canvas p-5">
            <h2 className="text-subhead text-ink">{t('imports.optionManual')}</h2>
            <p className="mt-3 mb-4 text-caption text-ink-list">{t(hasPermission(me, 'agents.edit_tree') ? 'imports.manualHint' : 'imports.manualNotAllowed')}</p>
            {hasPermission(me, 'agents.edit_tree') && (
              <LinkButton to="/agents?create=1" variant="secondary">
                <PencilLine aria-hidden size={16} />
                {t('agents.add')}
              </LinkButton>
            )}
          </section>
        ) : null}
      </Container>
    </>
  )
}

/** Decided 27/11/2026: "Nhập khách hàng" (02-05). */
export const ClientImportPage = () => <ImportNewPage scope="CLIENTS" />
/** Decided 30/11/2026: "Nhập đại lý" is the agent tree only (01). */
export const AgentImportPage = () => <ImportNewPage scope="AGENTS" />
/** Decided 30/11/2026: "Nhập hoạt động" (07). */
export const ActivityImportPage = () => <ImportNewPage scope="ACTIVITIES" />
