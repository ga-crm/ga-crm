import { Download, FileSpreadsheet, FileUp, List, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { t, tDynamic } from '../i18n'
import type { ProductFilePreview, ProductFileRow } from '../lib/productFile'
import { dropStaged, stageFile, stagedFile } from '../lib/stagedFiles'
import { useProductFile } from '../lib/useProductFile'
import type { ProductFileState } from '../lib/useProductFile'
import { useUrlState } from '../lib/useUrlState'
import { DataTable } from './DataTable'
import { TemplatePreview } from './TemplatePreview'
import { Alert, Button, Checkbox, Container, DialogBody, DialogFooter, FormError, LinkButton, NotSet, TruncatedText } from './ui'
import { badgeStatus, statusCell } from '../lib/statusCell'

/** How many rows of the file each type has, in the file's order. */
const typeCounts = (rows: readonly ProductFileRow[]) => {
  const counts = new Map<string, number>()
  for (const { productType } of rows) if (productType) counts.set(productType, (counts.get(productType) ?? 0) + 1)
  return [...counts].map(([type, count]) => t('productLines.typeOption', { type, count })).join(', ')
}

/** What the file holds, and whether the old codes of its products are hidden. Both keep their height. */
function FileSummary({ state }: { state: ProductFileState }) {
  const { preview, rows, replaced, pending } = state
  return (
    <>
      <p aria-live="polite" className="mt-3 min-h-[42px] text-caption text-ink-body">
        {preview && t('platformProducts.summary', { sheet: preview.sheet, found: preview.found, valid: rows.length, invalid: preview.problems.length })}
        {preview && preview.repeated > 0 && <span className="block">{t('platformProducts.repeated', { count: preview.repeated })}</span>}
        {preview && <span className="block text-ink-meta">{pending ? t('platformProducts.progress', { done: state.sent, total: rows.length }) : typeCounts(rows)}</span>}
      </p>
      <label className="mb-3 flex min-h-[42px] items-start gap-2 text-caption text-ink-body">
        <Checkbox className="mt-0.5" disabled={replaced.length === 0 || pending} checked={state.hideOld && replaced.length > 0} onChange={state.setHideOld} />
        <span className="min-w-0 break-words">{replaced.length > 0 ? t('platformProducts.hideReplaced', { count: replaced.length, codes: replaced.map((product) => product.productCode).join(', ') }) : t('platformProducts.noReplaced')}</span>
      </label>
    </>
  )
}

function Problems({ problems }: { problems: ProductFilePreview['problems'] }) {
  return (
    <DataTable<ProductFilePreview['problems'][number]>
      rows={problems}
      rowKey="r"
      minWidth={480}
      fill={false}
      columns={[
        { key: 'row', title: t('platformProducts.row'), width: 72, className: 'tabular-nums', render: (_value, problem) => problem.r },
        { key: 'code', title: t('products.code'), width: 150, ellipsis: true, render: (_value, problem) => <span title={problem.code ?? undefined}>{problem.code ?? '-'}</span> },
        { key: 'reasons', title: t('platformProducts.reasons'), width: 258, render: (_value, problem) => problem.reasons.map((reason) => tDynamic(`products.problem.${reason}`, reason)).join(', ') },
      ]}
    />
  )
}

/** The catalogue file in a dialog of the catalogue's own screen, which the Platform Admin has too. */
export function ProductFileForm({ onClose }: { onClose: () => void }) {
  const picker = useRef<HTMLInputElement>(null)
  const state = useProductFile(onClose)
  const { file, preview, rows, pending } = state
  return (
    <>
      <DialogBody>
        <p className="mb-3 text-caption text-ink-meta">{t('platformProducts.uploadHint')}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" disabled={pending} onClick={() => picker.current?.click()}>
            <FileUp aria-hidden size={16} />
            {t('platformProducts.chooseFile')}
          </Button>
          <input
            ref={picker}
            type="file"
            accept=".xlsx,.xls,.csv"
            hidden
            onChange={(event) => {
              const picked = event.target.files?.[0]
              event.target.value = ''
              if (picked) void state.choose(picked)
            }}
          />
          <span className="min-w-0 flex-1 truncate text-caption text-ink-body" title={file?.name}>
            {file ? file.name : t('platformProducts.noFile')}
          </span>
        </div>
        <FileSummary state={state} />
        <h3 className="mb-1 text-caption font-medium text-ink">{t('platformProducts.problemsTitle')}</h3>
        <div className="h-48 overflow-auto">{preview && preview.problems.length > 0 ? <Problems problems={preview.problems} /> : <p className="h-full rounded-md border border-band p-3 text-caption text-ink-meta">-</p>}</div>
        <FormError message={state.error} />
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" disabled={pending} onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button disabled={rows.length === 0 || pending} onClick={state.submit}>
          {t('platformProducts.submit', { count: rows.length })}
        </Button>
      </DialogFooter>
    </>
  )
}

const TEMPLATE = '/api/v1/platform/products/template.xlsx'

/**
 * Decided 09/12/2026 (owner): the tab "Nhập loại sản phẩm" of "Nhập sản phẩm". The file is checked as
 * soon as it is chosen; nothing is written until the button is pressed. As on the other import
 * screens, the URL names the chosen file, so a reload or the other tab does not lose it.
 */
export function ProductTypeImport() {
  const navigate = useNavigate()
  const url = useUrlState()
  const fileKey = url.get('types')
  const staged = useRef<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const state = useProductFile(() => {
    if (staged.current) void dropStaged(staged.current)
    navigate('/products?view=catalogue&order=desc')
  })
  const { file, preview, rows, pending } = state
  const codes = new Set(state.known.map((product) => product.productCode))

  useEffect(() => {
    if (!fileKey || staged.current === fileKey) return
    let live = true
    void stagedFile(fileKey).then((found) => {
      if (!live) return
      if (!found) {
        url.set({ types: null })
        return
      }
      staged.current = fileKey
      void state.choose(new File([found.data], found.name))
    })
    return () => {
      live = false
    }
    // Only a new key in the URL brings a file back; state and url are new objects each render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey])

  const pick = (picked: File | undefined) => {
    if (!picked || pending) return
    void state.choose(picked)
    void stageFile(picked).then((key) => {
      staged.current = key
      url.set({ types: key })
    })
  }
  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    pick(event.dataTransfer.files[0])
  }

  return (
    <Container className="grid gap-6 pb-8 lg:grid-cols-2">
      <section className="min-w-0 rounded-lg border border-band bg-canvas p-5">
        <h2 className="text-subhead text-ink">{t('imports.optionFile')}</h2>
        <ol className="mt-3 mb-4 list-decimal space-y-1 pl-5 text-caption text-ink-list">
          <li>{t('imports.typesStep1')}</li>
          <li>{t('imports.typesStep2')}</li>
          <li>{t('imports.typesStep3')}</li>
        </ol>
        <span className="flex flex-col gap-2 sm:flex-row">
          <LinkButton href={TEMPLATE} download variant="secondary">
            <Download aria-hidden size={16} />
            {t('imports.downloadTemplate')}
          </LinkButton>
          <TemplatePreview url={TEMPLATE} />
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
          <span className="text-caption text-ink-meta">{t('imports.typesFileRules')}</span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            className="sr-only"
            disabled={pending}
            aria-label={t('imports.chooseFile')}
            onChange={(event) => {
              const picked = event.target.files?.[0]
              event.target.value = ''
              pick(picked)
            }}
          />
        </label>
        {preview ? <FileSummary state={state} /> : <div className="h-4" />}
        {state.error && <Alert className="mb-3">{state.error}</Alert>}
        <Button disabled={rows.length === 0 || pending} onClick={state.submit}>
          {t('platformProducts.submit', { count: rows.length })}
        </Button>
      </section>

      <section className="min-w-0 rounded-lg border border-band bg-canvas p-5">
        <h2 className="text-subhead text-ink">{t('imports.typesManual')}</h2>
        <p className="mt-3 mb-4 text-caption text-ink-list">{t('imports.typesManualHint')}</p>
        <span className="flex flex-col gap-2 sm:flex-row">
          <LinkButton to="/products?view=catalogue&create=1" variant="secondary">
            <Plus aria-hidden size={16} />
            {t('platformProducts.add')}
          </LinkButton>
          <LinkButton to="/products?view=catalogue" variant="secondary">
            <List aria-hidden size={16} />
            {t('imports.openCatalogue')}
          </LinkButton>
        </span>
      </section>

      {preview && preview.problems.length > 0 && (
        <section className="min-w-0 rounded-lg border border-band bg-canvas p-5 lg:col-span-2">
          <h2 className="mb-3 text-subhead text-ink">{t('platformProducts.problemsTitle')}</h2>
          <Problems problems={preview.problems} />
        </section>
      )}
      {rows.length > 0 && (
        <section className="min-w-0 rounded-lg border border-band bg-canvas p-5 lg:col-span-2">
          <h2 className="mb-3 text-subhead text-ink">{t('imports.typesPreview', { count: rows.length })}</h2>
          <DataTable<ProductFileRow>
            rows={rows}
            rowKey="productCode"
            minWidth={900}
            fill={false}
            columns={[
              { key: 'code', title: t('products.code'), width: 200, className: 'tabular-nums', render: (_value, row) => row.productCode },
              { key: 'type', title: t('products.type'), width: 200, render: (_value, row) => row.productType ?? <NotSet /> },
              { key: 'name', title: t('products.name'), render: (_value, row) => <TruncatedText text={row.productName} /> },
              {
                key: 'result',
                title: t('imports.typesResult'),
                width: 130,
                ...statusCell<ProductFileRow>((row) => (codes.has(row.productCode) ? badgeStatus('muted', t('imports.typesUpdate')) : badgeStatus('success', t('imports.typesNew')))),
              },
            ]}
          />
        </section>
      )}
    </Container>
  )
}
