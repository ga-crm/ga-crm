import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Copy } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { DataTable } from '../components/DataTable'
import type { DataColumns, SortOrder } from '../components/DataTable'
import { Alert, Button, Card, Checkbox, ClearFilters, EmptyState, FilterBand, FilterField, LinkButton, PageHeader, SearchInput, Spinner, TabBar, TruncatedText } from '../components/ui'
import { t } from '../i18n'
import { normalizeName } from '../lib/agentTree'
import { api } from '../lib/api'
import { bookSheets } from '../lib/clientBookFile'
import { ownerSpans, policyCounts, problemsByCell, sheetText } from '../lib/contractFile'
import type { CellProblem, ContractSheet, ContractSheetRow } from '../lib/contractFile'
import { readWorkbook } from '../lib/spreadsheet'
import { stagedFile } from '../lib/stagedFiles'
import { toast } from '../lib/toast'
import type { ImportProblem, Page } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'

const ERRORS_PAGE = 500 // GET /imports/:id/errors
const WIDE = new Set(['bên mua bh', 'nđbh chính', 'địa chỉ', 'thông tin chăm sóc', 'lịch sử chăm sóc', 'email', 'tên sản phẩm', 'người được bh của sản phẩm'])
const KINDS = ['contracts', 'clients', 'products', 'types'] as const
/** The tab of each sheet of the three-sheet file (decided 10/12/2026). */
const TAB_LABEL = { contracts: 'importAll.clientsSheet', clients: 'importAll.clientsSheet', products: 'importAll.linesSheet', types: 'importAll.typesSheet' } as const satisfies Record<ContractSheet['kind'], string>
const TITLE = { contracts: 'importSheet.title', clients: 'importSheet.title', products: 'importSheet.productTitle', types: 'importSheet.typesTitle' } as const satisfies Record<ContractSheet['kind'], string>
/** The import sheets whose problems a sheet of the file shows. */
const problemSheets = (kind: ContractSheet['kind']) => (kind === 'products' ? ['04_policy_products'] : kind === 'types' ? [] : ['02_clients', '03_policies'])
const compare = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' }).compare

/** Every error and warning "Kiểm tra file" found for the import, page by page. */
async function allProblems(importId: string, signal: AbortSignal): Promise<ImportProblem[]> {
  const items: ImportProblem[] = []
  for (let page = 1; ; page++) {
    const found = await api.get<Page<ImportProblem>>(`/imports/${importId}/errors`, { page, pageSize: ERRORS_PAGE }, { signal })
    items.push(...found.items)
    if (items.length >= found.total || found.items.length === 0) return items
  }
}

/**
 * The browser's older copy command, for where the clipboard API is refused (an embedded browser, a
 * page without the permission): copies the text through a hidden text box.
 */
function copyByCommand(value: string): boolean {
  const box = document.createElement('textarea')
  box.value = value
  box.setAttribute('readonly', '')
  box.style.position = 'fixed'
  box.style.opacity = '0'
  document.body.appendChild(box)
  box.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    box.remove()
  }
}

/**
 * Decided 06/12/2026 (owner): the client file chosen on "Nhập khách hàng", looked at as a
 * spreadsheet in a tab of its own: every column of the file, each policy owner's policies together
 * with their details merged across them and how many policies they hold, filters and sorting on
 * every column, a copy that pastes into Excel or Google Sheets. Read only. After "Kiểm tra file" the
 * cells the check refused are marked. The file stays in this browser (lib/stagedFiles.ts).
 */
export function ImportSheetPage() {
  const { key = '' } = useParams()
  const url = useUrlState()
  const search = url.get('q')
  const onlyProblems = url.get('errors') === '1'
  const sortColumn = url.get('sort') || null
  const order = url.oneOf('order', ['asc', 'desc'] as const) || null

  const file = useQuery({
    queryKey: ['stagedSheet', key],
    queryFn: async () => {
      const staged = await stagedFile(key)
      if (!staged) return null
      return { name: staged.name, importId: staged.importId, sheets: bookSheets(readWorkbook(staged.data)) }
    },
    staleTime: Infinity,
    retry: false,
  })
  const importId = file.data?.importId ?? null
  const problems = useQuery({
    queryKey: ['stagedSheet', key, 'problems', importId],
    queryFn: ({ signal }) => allProblems(importId!, signal),
    enabled: !!importId,
    staleTime: 60_000,
  })

  // Decided 10/12/2026: the three-sheet file shows one sheet at a time, in tabs
  const sheets = file.data?.sheets ?? []
  const view = url.oneOf('view', KINDS)
  const sheet = sheets.find((item) => item.kind === view) ?? sheets[0] ?? null
  const fromBook = url.get('from') === 'all'
  const headers = useMemo(() => sheet?.headers ?? [], [sheet])
  const marks = useMemo(() => {
    if (!problems.data || !sheet) return new Map<string, CellProblem[]>()
    const wanted = problemSheets(sheet.kind)
    return problemsByCell(
      problems.data.filter((problem) => wanted.includes(problem.sheet.trim().toLowerCase())),
      headers,
    )
  }, [problems.data, headers, sheet])
  const marked = (row: ContractSheetRow) => [...marks.keys()].some((cellKey) => cellKey.startsWith(`${row.r}:`))
  const filters = headers.map((_, index) => url.get(`c${index}`))

  const rows = useMemo(() => {
    if (!sheet) return []
    const wanted = normalizeName(search.trim())
    const columnWanted = filters.map((value) => normalizeName(value.trim()))
    const kept = sheet.rows.filter(
      (row) =>
        (!wanted || row.cells.some((cell) => cell !== null && normalizeName(cell).includes(wanted))) &&
        columnWanted.every((value, index) => !value || normalizeName(row.cells[index] ?? '').includes(value)) &&
        (!onlyProblems || marked(row)),
    )
    const index = sortColumn === null ? -1 : Number(sortColumn)
    if (index < 0 || !order) return kept
    // Owners stay together: owners by their first row's value, then their policies by it
    const direction = order === 'asc' ? 1 : -1
    const byValue = (a: ContractSheetRow, b: ContractSheetRow) => compare(a.cells[index] ?? '', b.cells[index] ?? '') * direction
    const groups = new Map<string, ContractSheetRow[]>()
    for (const row of kept) groups.set(row.owner, [...(groups.get(row.owner) ?? []), row])
    return [...groups.values()].map((group) => [...group].sort(byValue)).sort((a, b) => byValue(a[0], b[0])).flat()
    // One key for the column filters: their number changes with the sheet (decided 10/12/2026)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, search, onlyProblems, sortColumn, order, marks, filters.join('\u0000')])

  const spans = useMemo(() => ownerSpans(rows), [rows])
  const counts = useMemo(() => policyCounts(rows), [rows])
  const spanOf = new Map(rows.map((row, at) => [row, spans[at]]))

  // The page title names the file, so the tab is found among others
  useEffect(() => {
    if (file.data) document.title = `${file.data.name} - ${t(sheet ? TITLE[sheet.kind] : 'importSheet.title')}`
  }, [file.data, sheet])

  if (file.isPending) return <Spinner fullPage />
  if (!file.data || !sheet)
    return (
      <>
        <PageHeader title={t('importSheet.title')} />
        <Card>
          <EmptyState>
            <p>{file.data ? t('importSheet.notContract') : t('importSheet.gone')}</p>
            <LinkButton to={fromBook ? '/clients/import-all' : '/clients/import'} variant="secondary" className="mt-4">
              <ArrowLeft aria-hidden size={16} />
              {t('importSheet.back')}
            </LinkButton>
          </EmptyState>
        </Card>
      </>
    )

  const buyer = headers.findIndex((name) => normalizeName(name) === normalizeName('Bên mua BH'))
  const owned = new Set(sheet.ownerColumns)
  const cellKeyOf = (row: ContractSheetRow, index: number) => `${row.r}:${index}`
  const problemClass = (found: CellProblem[] | undefined) => (!found ? '' : found.some((item) => item.severity === 'error') ? 'sheet-error' : 'sheet-warning')

  const dataColumn = (index: number): DataColumns<ContractSheetRow>[number] => {
    const name = headers[index]
    const filter = filters[index]
    return {
      key: String(index),
      width: WIDE.has(name.trim().toLowerCase()) ? 240 : 150,
      // The column letter of the file before its name, on one line: "(D) Bên mua BH"
      title: <TruncatedText text={t('importSheet.columnTitle', { letter: sheet.letters[index], name })} />,
      fixed: index === buyer ? 'left' : undefined,
      filtered: !!filter,
      filterDropdown: () => (
        <div className="w-64 p-2">
          <SearchInput label={t('importSheet.filterColumn', { column: name })} placeholder={t('importSheet.filterColumn', { column: name })} value={filter} onValueChange={(value) => url.set({ [`c${index}`]: value || null, page: null })} />
        </div>
      ),
      onCell: (row) => {
        const found = marks.get(cellKeyOf(row, index))
        return {
          rowSpan: owned.has(index) ? spanOf.get(row) : 1,
          className: problemClass(found),
          title: found?.map((item) => item.message).join('\n'),
        }
      },
      render: (_value, row) => {
        const value = row.cells[index]
        return value === null ? null : marks.has(cellKeyOf(row, index)) ? <span className="block truncate">{value}</span> : <TruncatedText text={value} />
      },
    }
  }

  const countColumn: DataColumns<ContractSheetRow>[number] = {
    key: 'count',
    title: t(sheet.kind === 'products' ? 'importSheet.productCount' : 'importSheet.count'),
    width: 96,
    align: 'right',
    fixed: 'left',
    className: 'tabular-nums',
    onCell: (row) => ({ rowSpan: spanOf.get(row) }),
    render: (_value, row) => counts.get(row.owner),
  }
  const columns: DataColumns<ContractSheetRow> = [
    {
      key: 'row',
      title: t('importSheet.row'),
      width: 72,
      align: 'right',
      fixed: 'left',
      className: 'tabular-nums text-ink-meta',
      onCell: (row) => {
        const found = marks.get(`${row.r}:-1`)
        return { className: problemClass(found), title: found?.map((item) => item.message).join('\n') }
      },
      render: (_value, row) => row.r,
    },
    ...(buyer >= 0 ? [dataColumn(buyer)] : []),
    // A client list holds no policies to count (decided 07/12/2026), nor does the catalogue sheet
    ...(sheet.kind === 'clients' || sheet.kind === 'types' ? [] : [countColumn]),
    ...headers.map((_, index) => index).filter((index) => index !== buyer).map(dataColumn),
  ]

  const owners = counts.size
  /** What the rows are, in the words of the file's kind. */
  const totals = (count: number, groups: number) =>
    sheet.kind === 'types'
      ? t('importSheet.typeTotals', { codes: count })
      : sheet.kind === 'clients'
        ? t('importSheet.clientTotals', { clients: count })
        : sheet.kind === 'products' ? t('importSheet.productTotals', { products: count, policies: groups }) : t('importSheet.totals', { policies: count, owners: groups })
  const filtered = !!(search || onlyProblems || filters.some(Boolean))
  const copy = async () => {
    const value = sheetText(headers, rows)
    let copied = false
    try {
      await navigator.clipboard.writeText(value)
      copied = true
    } catch {
      copied = copyByCommand(value)
    }
    if (copied) toast.success(t('importSheet.copied', { count: rows.length }), t('importSheet.copiedDetail'))
    else toast.error(t('importSheet.copyFailed'))
  }

  return (
    <>
      <PageHeader
        title={t(sheets.length > 1 ? 'importSheet.bookTitle' : TITLE[sheet.kind])}
        subtitle={[
          file.data.name,
          sheet.reportDate && t('importSheet.reportDate', { date: sheet.reportDate.split('-').reverse().join('/') }),
          sheet.agentCode && t('importSheet.agent', { agent: [sheet.agentCode, sheet.agentName].filter(Boolean).join(' - ') }),
          totals(sheet.rows.length, policyCounts(sheet.rows).size),
        ]
          .filter(Boolean)
          .join(' · ')}
        action={
          <LinkButton to={importId ? `/imports/${importId}` : `${fromBook ? '/clients/import-all' : sheet.kind === 'products' ? '/products/import' : '/clients/import'}?file=${encodeURIComponent(key)}`} variant="secondary">
            <ArrowLeft aria-hidden size={16} />
            {t(importId ? 'importSheet.backToCheck' : 'importSheet.back')}
          </LinkButton>
        }
      />
      {sheets.length > 1 && (
        <TabBar
          label={t('importSheet.sheets')}
          value={sheet.kind}
          items={sheets.map((item) => ({ value: item.kind, label: `${t(TAB_LABEL[item.kind])} (${item.rows.length})` }))}
          // Columns differ between sheets, so their filters and order do not carry over
          onValueChange={(value) => url.set({ view: value === sheets[0].kind ? null : value, q: null, sort: null, order: null, ...Object.fromEntries(headers.map((_, index) => [`c${index}`, null])) })}
        />
      )}
      <FilterBand className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <FilterField label={t('common.search')} className="sm:w-80 sm:flex-none">
          <SearchInput label={t('common.search')} placeholder={t('importSheet.searchPlaceholder')} value={search} onValueChange={(value) => url.set({ q: value || null })} />
        </FilterField>
        {importId && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-caption text-ink-body md:min-h-9">
            <Checkbox checked={onlyProblems} onChange={(checked) => url.set({ errors: checked ? 1 : null })} />
            {t('importSheet.onlyProblems', { count: new Set([...marks.keys()].map((cellKey) => cellKey.split(':')[0])).size })}
          </label>
        )}
        <ClearFilters active={filtered} onClear={() => url.set(Object.fromEntries([['q', null], ['errors', null], ...headers.map((_, index) => [`c${index}`, null])]))} />
        <span className="flex items-center gap-3 sm:ml-auto">
          <span className="text-caption text-ink-meta">{totals(rows.length, owners)}</span>
          <Button variant="secondary" disabled={rows.length === 0} onClick={() => void copy()}>
            <Copy aria-hidden size={16} />
            {t('importSheet.copy')}
          </Button>
        </span>
      </FilterBand>
      <Card>
        {problems.isError && <Alert className="m-4">{t('importSheet.problemsFailed')}</Alert>}
        {rows.length === 0 ? (
          <EmptyState>{t('importSheet.noMatch')}</EmptyState>
        ) : (
          <DataTable<ContractSheetRow>
            virtual
            rows={rows}
            rowKey="r"
            minWidth={72 + 96 + headers.reduce((sum, name) => sum + (WIDE.has(name.trim().toLowerCase()) ? 240 : 150), 0)}
            columns={columns}
            sort={{
              key: sortColumn ?? '',
              order: sortColumn ? ((order || null) as SortOrder) : null,
              keys: headers.map((_, index) => String(index)),
              // Only a non-default order goes in the URL (ga-crm-ui)
              onChange: (next, column) => url.set({ sort: next ? column : null, order: next }),
            }}
            className="sheet-grid"
          />
        )}
      </Card>
    </>
  )
}
