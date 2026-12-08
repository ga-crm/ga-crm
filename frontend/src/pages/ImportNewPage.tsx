import { useQueryClient } from '@tanstack/react-query'
import { Download, FileInput, FileSpreadsheet, PencilLine, Table2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { DragEvent, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { hasPermission } from '../auth/access'
import { useMe } from '../auth/useMe'
import { ProductTypeImport } from '../components/ProductFileImport'
import { Alert, Button, Container, Notice, PageHeader, LinkButton, TabBar } from '../components/ui'
import { TemplatePreview } from '../components/TemplatePreview'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { canEditProducts, canImport } from '../lib/nav'
import { keys } from '../lib/queries'
import { dropOldStaged, linkImport, stageFile, stagedFile } from '../lib/stagedFiles'
import { useUrlState } from '../lib/useUrlState'
import { readClientListFile, readContractFile, readProductFile } from '../lib/contractFile'
import type { ContractFile } from '../lib/contractFile'
import { parseWorkbook, pickCells, readWorkbook } from '../lib/spreadsheet'
import type { ImportPlan, ImportScope } from '../lib/types'

/**
 * Decided 30/11/2026: each "Dữ liệu" screen does one job and no two import the same data: leads (their
 * own page), clients and their policies (02-05), the agent tree (01), the agents' activities (07). The
 * API keeps to the scope it is sent; this screen sends only Success sheets, so the preview names the
 * ones another screen imports.
 */
/** Decided 07/12/2026 (owner): the product file has its own screen; the API takes it in the CLIENTS scope. */
type ImportScreen = ImportScope | 'PRODUCTS'

const SCOPES: Record<
  ImportScreen,
  {
    template: string
    sheets: readonly string[]
    title: 'imports.clientsTitle' | 'imports.productsTitle' | 'imports.agentsTitle' | 'imports.activitiesTitle'
    hint: 'imports.clientsHint' | 'imports.productsHint' | 'imports.agentsHint' | 'imports.activitiesHint'
    /** The first two steps; the client template is the contract list, with no 00_README sheet. */
    steps: readonly ['imports.step1' | 'imports.clientsStep1' | 'imports.productsStep1', 'imports.step2' | 'imports.clientsStep2']
  }
> = {
  CLIENTS: { template: '/api/v1/clients/contracts/template.xlsx', sheets: ['02_Clients', '03_Policies', '04_Policy_Products', '05_Applications'], title: 'imports.clientsTitle', hint: 'imports.clientsHint', steps: ['imports.clientsStep1', 'imports.clientsStep2'] },
  PRODUCTS: { template: '/api/v1/clients/product-lines/template.xlsx', sheets: ['04_Policy_Products'], title: 'imports.productsTitle', hint: 'imports.productsHint', steps: ['imports.productsStep1', 'imports.clientsStep2'] },
  AGENTS: { template: '/api/v1/imports/templates/AGENTS.xlsx', sheets: ['01_Agents'], title: 'imports.agentsTitle', hint: 'imports.agentsHint', steps: ['imports.step1', 'imports.step2'] },
  ACTIVITIES: { template: '/api/v1/imports/templates/ACTIVITIES.xlsx', sheets: ['07_Activities'], title: 'imports.activitiesTitle', hint: 'imports.activitiesHint', steps: ['imports.step1', 'imports.step2'] },
}
/** Every sheet of a Success workbook that some screen imports. */
const SUCCESS_SHEETS = Object.values(SCOPES).flatMap((config) => config.sheets.map((name) => name.toLowerCase()))
const MAX_SHEETS = 30 // CreateImportDto
const CHUNK_SIZE = 500 // Section 17.10
const MAX_FILE_BYTES = 25 * 1024 * 1024


/** IMP-3: plan, send in chunks, check. Nothing is written until the next screen confirms it. */
export function ImportNewPage({ screen, tabs }: { screen: ImportScreen; /** The tab row of a screen with more than one file. */ tabs?: ReactNode }) {
  const config = SCOPES[screen]
  const forProducts = screen === 'PRODUCTS'
  const scope: ImportScope = forProducts ? 'CLIENTS' : screen
  const { data: me } = useMe()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  // Decided 03/12/2026: the insurer's contract list, recognised as soon as the file is chosen
  const [contract, setContract] = useState<ContractFile | null>(null)
  // Decided 06/12/2026: the chosen file kept in this browser for its spreadsheet view (lib/stagedFiles.ts)
  const staged = useRef<string | null>(null)
  const picked = useRef<File | null>(null)
  // Decided 06/12/2026: the URL names the kept file, so a reload or coming back from its spreadsheet
  // view finds the chosen file again instead of an empty screen
  const url = useUrlState()
  const fileKey = url.get('file')
  useEffect(() => {
    void dropOldStaged()
  }, [])
  useEffect(() => {
    if (!fileKey || staged.current === fileKey) return
    let live = true
    void stagedFile(fileKey).then((found) => {
      if (!live) return
      if (found) choose(new File([found.data], found.name), fileKey)
      else url.set({ file: null })
    })
    return () => {
      live = false
    }
    // Only a new key in the URL brings a file back; choose and url are new objects each render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey])

  /** The kept copy of the chosen file, made once per file. */
  const keepFile = async (chosen: File) => {
    staged.current ??= await stageFile(chosen)
    return staged.current
  }

  /** Decided 06/12/2026 (owner): the spreadsheet view opens in this tab; its back button returns here with the file. */
  const openSheet = async () => {
    if (!file) return
    const key = await keepFile(file)
    if (!key) {
      setError(t('imports.openSheetFailed'))
      return
    }
    // The URL names the kept file first, so Back from the spreadsheet finds it again
    url.set({ file: key })
    navigate(`/clients/import/sheet/${key}`)
  }

  /** A file the person picked, or (with its key) the kept file the URL names. */
  const choose = (chosen: File | undefined, key?: string) => {
    setError(null)
    setContract(null)
    staged.current = key ?? null
    picked.current = chosen ?? null
    if (!key) url.set({ file: null })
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
    if (!key)
      void stageFile(chosen).then((kept) => {
        // Another file may have been picked meanwhile
        if (!kept || picked.current !== chosen) return
        staged.current = kept
        url.set({ file: kept })
      })
    if (scope === 'CLIENTS')
      void chosen
        .arrayBuffer()
        .then((data) => {
          const sheets = readWorkbook(data)
          // Decided 07/12/2026: the insurer's client list as well
          setContract(readProductFile(sheets) ?? readContractFile(sheets) ?? readClientListFile(sheets))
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
      let contractFile = false
      try {
        const data = await file.arrayBuffer()
        // Decided 03/12/2026: a contract list goes in as the 02_Clients and 03_Policies it holds
        // Decided 06/12/2026: the uploader owns the file's policies, so their code fills the agent column
        const book = scope === 'CLIENTS' ? readWorkbook(data) : null
        // Decided 07/12/2026: the insurer's client list goes in as the 02_Clients it holds
        // and the product file as the 04_Policy_Products it holds
        const found = book ? (readProductFile(book) ?? readContractFile(book, me?.user.agentCode) ?? readClientListFile(book)) : null
        agentFile = found && found.kind !== 'contracts' ? undefined : (me?.user.agentCode ?? found?.agentCode) || undefined
        contractFile = !!found
        // Each kind of file has its own screen (decided 30/11/2026); a Success workbook goes in with the clients
        if (forProducts ? found?.kind !== 'products' : found?.kind === 'products') {
          setError(t(forProducts ? 'imports.notProductFile' : 'imports.productFileElsewhere'))
          setProgress(null)
          return
        }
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
        kind: 'SUCCESS',
        scope,
        agentFile,
        sheets: sheets.map(({ name, headers }) => ({ name, headers })),
      })
      importId = plan.id
      // The spreadsheet view of this file can then show what the check refuses (decided 06/12/2026)
      if (contractFile) {
        const key = await keepFile(file)
        if (key) await linkImport(key, plan.id)
      }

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
  // A recognised file that another screen imports: say so and take it there
  const misplaced = !!contract && (contract.kind === 'products') !== forProducts
  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    if (!running) choose(event.dataTransfer.files[0])
  }

  return (
    <>
      <PageHeader title={t(config.title)} subtitle={t(config.hint)} />
      {tabs}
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
                {misplaced
                  ? t(forProducts ? 'imports.clientFileElsewhere' : 'imports.productFileElsewhere')
                  : contract.kind === 'products'
                  ? t('imports.productFile', { products: contract.products, policies: contract.policies })
                  : contract.kind === 'clients'
                  ? t('imports.clientListFile', { clients: contract.clients })
                  : t('imports.contractFile', { policies: contract.policies, agent: contract.agentCode ? ` (FC ${contract.agentCode}${contract.agentName ? ` - ${contract.agentName}` : ''})` : '' })}
                {!misplaced && contract.kind === 'contracts' && contract.stated !== null && contract.stated !== contract.policies && ` ${t('imports.contractCountDiffers', { stated: contract.stated })}`}
              </Notice>
              {misplaced ? (
                <LinkButton to={`${forProducts ? '/clients/import' : '/products/import'}${fileKey ? `?file=${encodeURIComponent(fileKey)}` : ''}`} className="mt-3">
                  {t(forProducts ? 'imports.openClientImport' : 'imports.openProductImport')}
                </LinkButton>
              ) : (
                // Decided 06/12/2026: the whole file as a spreadsheet, on its own page
                <Button variant="secondary" className="mt-3" disabled={running} onClick={() => void openSheet()}>
                  <Table2 aria-hidden size={16} />
                  {t('imports.openSheet')}
                </Button>
              )}
            </div>
          )}
          <div className="mt-4">
            {error && <Alert className="mb-3">{error}</Alert>}
            {progress && (
              <div className="mb-3" role="status">
                <div className="h-1.5 overflow-hidden rounded-sm bg-band">
                  <div className="h-full bg-primary transition-[width] duration-150 motion-reduce:transition-none" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
                </div>
                <p className="mt-1 text-caption text-ink-meta">{t('imports.progress', { done: progress.done, total: progress.total })}</p>
              </div>
            )}
            <Button disabled={!file || running || misplaced} onClick={() => void run()}>
              {running ? t('imports.checking') : t('imports.check')}
            </Button>
          </div>
        </section>

        {forProducts ? (
          <section className="rounded-lg border border-band bg-canvas p-5">
            <h2 className="text-subhead text-ink">{t('imports.noClientsYet')}</h2>
            <p className="mt-3 mb-4 text-caption text-ink-list">{t('imports.noClientsYetHint')}</p>
            <LinkButton to="/clients/import" variant="secondary">
              <FileInput aria-hidden size={16} />
              {t('imports.openClientImport')}
            </LinkButton>
          </section>
        ) : scope === 'CLIENTS' ? (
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
export const ClientImportPage = () => <ImportNewPage screen="CLIENTS" />
/**
 * Decided 07/12/2026: "Nhập sản phẩm", the products of customers already in the CRM. Decided 09/12/2026
 * (owner): a second tab, "Nhập loại sản phẩm", loads the codes and types of the shared catalogue, for
 * whoever keeps it (TENANT-5). Someone with one of the two rights sees that one, without tabs.
 */
export function ProductImportPage() {
  const { data: me } = useMe()
  const url = useUrlState()
  const importsLines = !!me && canImport(me)
  const keepsTypes = !!me && canEditProducts(me)
  const types = keepsTypes && (!importsLines || url.get('tab') === 'types')
  const tabs = importsLines && keepsTypes && (
    <Container className="flex-none">
      <TabBar
        label={t('imports.productsTitle')}
        value={types ? 'types' : 'products'}
        onValueChange={(value) => url.set({ tab: value === 'types' ? 'types' : null, columns: null })}
        items={[
          { value: 'products', label: t('imports.productsTitle') },
          { value: 'types', label: t('imports.typesTitle') },
        ]}
      />
    </Container>
  )
  if (!types) return <ImportNewPage screen="PRODUCTS" tabs={tabs} />
  return (
    <>
      <PageHeader title={t('imports.typesTitle')} subtitle={t('imports.typesHint')} />
      {tabs}
      <ProductTypeImport />
    </>
  )
}
/** Decided 30/11/2026: "Nhập đại lý" is the agent tree only (01). */
export const AgentImportPage = () => <ImportNewPage screen="AGENTS" />
/** Decided 30/11/2026: "Nhập hoạt động" (07). */
export const ActivityImportPage = () => <ImportNewPage screen="ACTIVITIES" />
