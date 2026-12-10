import { useQueryClient } from '@tanstack/react-query'
import { Download, FileSpreadsheet, FileInput, Table2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMe } from '../auth/useMe'
import { TemplatePreview } from '../components/TemplatePreview'
import { Alert, Button, Container, LinkButton, PageHeader } from '../components/ui'
import { t } from '../i18n'
import { errorMessage } from '../lib/api'
import { readClientBookLines } from '../lib/clientBookFile'
import type { ClientBookLines } from '../lib/clientBookFile'
import { readClientListFile, readContractFile } from '../lib/contractFile'
import type { ContractFile } from '../lib/contractFile'
import { canImportProductLines, canReviewProductCodes } from '../lib/nav'
import { keys } from '../lib/queries'
import { sendImport } from '../lib/sendImport'
import { readWorkbook } from '../lib/spreadsheet'
import { linkImport, stageFile, stagedFile } from '../lib/stagedFiles'
import { useUrlState } from '../lib/useUrlState'

/** The formatted three-sheet template, made-up data only (backend client-book-template.util.ts). */
export const CLIENT_BOOK_TEMPLATE = '/api/v1/clients/contracts/book-template.xlsx'
const MAX_FILE_BYTES = 25 * 1024 * 1024

/** What the file holds for the client import: its contracts (or client list) and its product lines. */
interface Book {
  clients: ContractFile | null
  lines: ClientBookLines | null
}

/**
 * Decided 10/12/2026 (owner): "Nhập tất cả thông tin khách hàng", one workbook with the sheets
 * Khách hàng, Sản phẩm and Loại sản phẩm, each found by its headers, as the scenario of 09/12/2026
 * sets it. Sản phẩm joins Khách hàng by Số HĐBH and Loại sản phẩm by Mã sản phẩm. The file never
 * changes the shared catalogue (TENANT-5): codes it lacks wait in "Mã sản phẩm chờ duyệt". It all
 * goes in as one import of 02_Clients, 03_Policies and 04_Policy_Products, written only once its
 * preview is confirmed (IMP-3).
 */
export function ClientBookImportPage() {
  const { data: me } = useMe()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const url = useUrlState()
  const fileKey = url.get('file')
  const reviews = !!me && canReviewProductCodes(me)
  const [file, setFile] = useState<File | null>(null)
  const [book, setBook] = useState<Book | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const staged = useRef<string | null>(null)
  const latest = useRef<File | null>(null)

  /** A file the person picked, or (with its key) the kept file the URL names. */
  const choose = async (picked: File | undefined, key?: string) => {
    setError(null)
    setBook(null)
    setFile(null)
    latest.current = picked ?? null
    if (!picked) return
    if (!picked.name.toLowerCase().endsWith('.xlsx')) return setError(t('imports.wrongType'))
    if (picked.size > MAX_FILE_BYTES) return setError(t('imports.tooBig'))
    setFile(picked)
    if (!key) {
      void stageFile(picked).then((kept) => {
        staged.current = kept
        if (kept && latest.current === picked) url.set({ file: kept })
      })
    }
    try {
      const sheets = readWorkbook(await picked.arrayBuffer())
      if (latest.current !== picked) return
      // The uploader owns the file's policies, so their code fills the agent column (decided 06/12/2026)
      setBook({ clients: readContractFile(sheets, me?.user.agentCode) ?? readClientListFile(sheets), lines: readClientBookLines(sheets) })
    } catch {
      setError(t('imports.unreadable'))
    }
  }

  // A reload, or Back from the import's preview, finds the chosen file again (decided 06/12/2026)
  useEffect(() => {
    if (!fileKey || staged.current === fileKey || !me) return
    let live = true
    void stagedFile(fileKey).then((found) => {
      if (!live) return
      if (!found) return url.set({ file: null })
      staged.current = fileKey
      void choose(new File([found.data], found.name), fileKey)
    })
    return () => {
      live = false
    }
    // Only a new key in the URL (or the signed-in user, for the agent code) brings a file back
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey, me])

  const run = async () => {
    if (!file || !book) return
    setError(null)
    setProgress({ done: 0, total: 0 })
    const sheets = [...(book.clients?.sheets ?? []), ...(book.lines?.sheets ?? [])]
    try {
      const id = await sendImport({
        fileName: file.name,
        scope: 'CLIENTS',
        // Decided 03/12/2026: a contract list is one agent's file; the API checks its splits as such
        agentFile: book.clients?.kind === 'contracts' ? (me?.user.agentCode ?? book.clients.agentCode) || undefined : undefined,
        sheets,
        onPlanned: async (plan) => {
          if (staged.current) await linkImport(staged.current, plan.id)
        },
        onProgress: (done, total) => setProgress({ done, total }),
      })
      await queryClient.invalidateQueries({ queryKey: keys.imports })
      navigate(`/imports/${id}`, { replace: true })
    } catch (failure) {
      setError(errorMessage(failure))
      setProgress(null)
    }
  }

  const running = progress !== null

  /** Decided 10/12/2026 (owner): the file's three sheets, looked at before the check, in this tab. */
  const openSheet = async () => {
    if (!file) return
    const key = staged.current ?? (await stageFile(file))
    if (!key) return setError(t('imports.openSheetFailed'))
    staged.current = key
    // The URL names the kept file first, so Back from the spreadsheet finds it again
    url.set({ file: key })
    navigate(`/clients/import/sheet/${key}?from=all`)
  }
  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    if (!running) void choose(event.dataTransfer.files[0])
  }
  const clients = book?.clients
  const lines = book?.lines
  const parts: [label: string, text: string][] = book
    ? [
        [
          t('importAll.clientsSheet'),
          !clients
            ? t('importAll.noClients')
            : clients.kind === 'contracts'
              ? t('importAll.clients', { policies: clients.policies, clients: clients.clients, agent: clients.agentCode ? ` (FC ${clients.agentCode}${clients.agentName ? ` - ${clients.agentName}` : ''})` : '' })
              : t('imports.clientListFile', { clients: clients.clients }),
        ],
        [t('importAll.linesSheet'), lines ? t('importAll.lines', { products: lines.products, policies: lines.policies }) : t('importAll.noLines')],
        [
          t('importAll.typesSheet'),
          lines?.catalogueCodes == null
            ? t('importAll.noTypes')
            : [
                t('importAll.types', { codes: lines.catalogueCodes }),
                lines.missingCodes.length > 0 && t('importAll.missingCodes', { count: lines.missingCodes.length, codes: lines.missingCodes.join(', ') }),
                lines.uncoded > 0 && t('importAll.uncoded', { count: lines.uncoded }),
              ]
                .filter(Boolean)
                .join(' '),
        ],
      ]
    : []
  const nothing = !!book && !clients && !lines

  return (
    <>
      <PageHeader title={t('importAll.title')} subtitle={t('importAll.hint')} />
      <Container className="grid gap-6 pb-8 lg:grid-cols-2">
        <section className="min-w-0 rounded-lg border border-band bg-canvas p-5">
          <h2 className="text-subhead text-ink">{t('imports.optionFile')}</h2>
          <ol className="mt-3 mb-4 list-decimal space-y-1 pl-5 text-caption text-ink-list">
            <li>{t('importAll.step1')}</li>
            <li>{t('importAll.step2')}</li>
            <li>{t('importAll.step3')}</li>
          </ol>
          <span className="flex flex-col gap-2 sm:flex-row">
            <LinkButton href={CLIENT_BOOK_TEMPLATE} download variant="secondary">
              <Download aria-hidden size={16} />
              {t('imports.downloadTemplate')}
            </LinkButton>
            {/* Decided 10/12/2026 (owner): the columns of each of the three sheets, read from the template */}
            <TemplatePreview url={CLIENT_BOOK_TEMPLATE} />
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
            <input
              type="file"
              accept=".xlsx"
              className="sr-only"
              disabled={running}
              aria-label={t('imports.chooseFile')}
              onChange={(event) => {
                const picked = event.target.files?.[0]
                event.target.value = ''
                void choose(picked)
              }}
            />
          </label>
          <dl aria-live="polite" className="mt-4 grid min-h-[84px] grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-caption">
            {parts.map(([label, text]) => (
              <div key={label} className="contents">
                <dt className="text-ink-meta">{label}</dt>
                <dd className="text-ink-body">{text}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4">
            {error && <Alert className="mb-3">{error}</Alert>}
            {nothing && <Alert className="mb-3">{t('importAll.nothing')}</Alert>}
            {progress && (
              <div className="mb-3" role="status">
                <div className="h-1.5 overflow-hidden rounded-sm bg-band">
                  <div className="h-full bg-primary transition-[width] duration-150 motion-reduce:transition-none" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
                </div>
                <p className="mt-1 text-caption text-ink-meta">{t('imports.progress', progress)}</p>
              </div>
            )}
            <span className="flex flex-col gap-2 sm:flex-row">
              <Button disabled={!book || nothing || running} onClick={() => void run()}>
                {running ? t('imports.checking') : t('importAll.check')}
              </Button>
              <Button variant="secondary" disabled={!book || nothing || running} onClick={() => void openSheet()}>
                <Table2 aria-hidden size={16} />
                {t('imports.openSheet')}
              </Button>
            </span>
          </div>
        </section>

        <section className="min-w-0 rounded-lg border border-band bg-canvas p-5">
          <h2 className="text-subhead text-ink">{t('importAll.howTitle')}</h2>
          <ul className="mt-3 mb-4 list-disc space-y-1 pl-5 text-caption text-ink-list">
            <li>{t('importAll.howClients')}</li>
            <li>{t('importAll.howLines')}</li>
            <li>{t('importAll.howTypes')}</li>
            <li>{t('importAll.howMain')}</li>
          </ul>
          <span className="flex flex-col gap-2 sm:flex-row">
            <LinkButton to="/clients/import" variant="secondary">
              <FileInput aria-hidden size={16} />
              {t('nav.clientImport')}
            </LinkButton>
            {me && canImportProductLines(me) && (
              <LinkButton to="/products/import" variant="secondary">
                <FileInput aria-hidden size={16} />
                {t('nav.productImport')}
              </LinkButton>
            )}
            {reviews && (
              <LinkButton to="/product-codes" variant="secondary">
                {t('nav.productCodes')}
              </LinkButton>
            )}
          </span>
        </section>
      </Container>
    </>
  )
}
