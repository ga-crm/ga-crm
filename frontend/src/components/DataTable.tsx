import { ConfigProvider, Table, theme as antdTheme } from 'antd'
import type { TableColumnsType, TableProps, ThemeConfig } from 'antd'
import viVN from 'antd/locale/vi_VN'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useIsMobile } from '../hooks/use-mobile'
import { cn } from '../lib/utils'

/**
 * Decided 30/11/2026: every table of the app is Ant Design's Table, dressed in the app's tokens.
 * Antd needs real colours (it derives hover and border shades from them), so the provider reads the
 * active theme's custom properties and reads them again whenever the theme or accent changes.
 */

const HEX = /^#[0-9a-f]{6}$/i

function readVar(style: CSSStyleDeclaration, name: string, fallback: string): string {
  const value = style.getPropertyValue(name).trim()
  return HEX.test(value) ? value : fallback
}

/** `amount` of `color` over `base`, as hex (the same mix the old table drew with color-mix). */
function mix(color: string, base: string, amount: number): string {
  const channel = (hex: string, index: number) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16)
  return `#${[0, 1, 2].map((index) => Math.round(channel(base, index) + (channel(color, index) - channel(base, index)) * amount).toString(16).padStart(2, '0')).join('')}`
}

function luminance(hex: string): number {
  return [0, 1, 2].map((index) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
}

function readTheme(): ThemeConfig {
  const style = getComputedStyle(document.documentElement)
  const canvas = readVar(style, '--color-canvas', '#ffffff')
  const ink = readVar(style, '--color-ink', '#000000')
  const primary = readVar(style, '--color-primary', '#0057d2')
  const head = mix(ink, canvas, 0.03)
  const rule = mix(ink, canvas, 0.07)
  return {
    algorithm: luminance(canvas) < 0.4 ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: primary,
      colorLink: primary,
      colorBgBase: canvas,
      colorTextBase: ink,
      colorBgContainer: canvas,
      colorText: readVar(style, '--color-ink-list', '#354a5f'),
      colorTextHeading: ink,
      colorTextDescription: readVar(style, '--color-ink-meta', '#475e75'),
      colorBorderSecondary: rule,
      fontFamily: style.getPropertyValue('--font-sans').trim() || 'inherit',
      fontSize: 14,
      borderRadius: 6,
      motionDurationMid: '0.2s',
    },
    components: {
      // Decided 30/11/2026: every button is antd's, one height, no shadow (design rules)
      Button: {
        controlHeight: 36,
        paddingInline: 14,
        fontWeight: 500,
        borderRadius: 8,
        primaryShadow: 'none',
        defaultShadow: 'none',
        dangerShadow: 'none',
        defaultBorderColor: mix(ink, canvas, 0.2),
        defaultColor: readVar(style, '--color-ink-body', '#223548'),
      },
      Table: {
        headerBg: head,
        headerColor: ink,
        headerSortActiveBg: mix(ink, canvas, 0.06),
        headerSortHoverBg: mix(ink, canvas, 0.06),
        fixedHeaderSortActiveBg: mix(ink, canvas, 0.06),
        bodySortBg: canvas,
        rowHoverBg: head,
        rowSelectedBg: mix(primary, canvas, 0.07),
        rowSelectedHoverBg: mix(primary, canvas, 0.11),
        footerBg: head,
        borderColor: rule,
        headerSplitColor: rule,
        headerBorderRadius: 0,
        cellPaddingBlock: 12,
        cellPaddingInline: 16,
        cellFontSize: 14,
        selectionColumnWidth: 44,
      },
    },
  }
}

/** Gives antd the active theme's colours, in Vietnamese. */
export function AntdTheme({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<ThemeConfig>(readTheme)
  useEffect(() => {
    // applyAppearance (lib/theme.ts) changes data-theme and the accent's inline properties on <html>
    const observer = new MutationObserver(() => setConfig(readTheme()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style', 'class'] })
    const system = matchMedia('(prefers-color-scheme: dark)')
    const onSystem = () => setConfig(readTheme())
    system.addEventListener('change', onSystem)
    return () => {
      observer.disconnect()
      system.removeEventListener('change', onSystem)
    }
  }, [])
  return (
    <ConfigProvider theme={config} locale={viVN}>
      {children}
    </ConfigProvider>
  )
}

export type DataColumns<T> = TableColumnsType<T>
export type SortOrder = 'asc' | 'desc' | null

/**
 * Decided 15/12/2026 (owner): a row that sums up the table or stands apart from its rows (the totals,
 * the leads nobody holds) sits under the rows, fixed at the bottom, in the colour of what it is:
 * `total` for a sum, `attention` for what needs someone to act. It is drawn by the same columns.
 */
export interface PinnedRow<T> {
  row: T
  tone: 'total' | 'attention'
  /** The row opens something, as a row of the table would. */
  onClick?: () => void
  /** The row is the one chosen (as rowClassName 'is-selected'). */
  selected?: boolean
}

/** The columns that draw cells: the leaves under the groups, in order. */
const leavesOf = <T,>(columns: DataColumns<T>): DataColumns<T> => columns.flatMap((column) => ('children' in column && column.children ? leavesOf(column.children) : [column]))

interface DataTableProps<T extends object> {
  columns: DataColumns<T>
  rows: readonly T[]
  rowKey: TableProps<T>['rowKey']
  /** Width from which the table scrolls sideways; columns keep their widths. */
  minWidth?: number
  /** The previous page stays while the next one loads; it fades. */
  loading?: boolean
  /**
   * A list's table fills its card and only its rows scroll, under a fixed header (default). A table
   * inside a page section passes false and grows with its rows.
   */
  fill?: boolean
  /** A totals row, fixed at the bottom: `Table.Summary.Cell`s. */
  summary?: ReactNode
  /** Rows fixed under the rows and tinted by their tone, drawn by the columns (decided 15/12/2026). */
  pinned?: readonly PinnedRow<T>[]
  /** One column sorted by the server, named by the column's `key`. */
  sort?: {
    key: string
    order: SortOrder
    /** Also gives the column chosen, for a table whose every column sorts (`keys`). */
    onChange: (order: SortOrder, key: string) => void
    /** Columns that may be sorted, when more than the one in `key` (the spreadsheet view, 06/12/2026). */
    keys?: readonly string[]
  }
  rowSelection?: TableProps<T>['rowSelection']
  /** Rows that open to show more under them, such as a policy owner's policies. */
  expandable?: TableProps<T>['expandable']
  /**
   * Draws only the rows in view, for lists of thousands of rows (the spreadsheet view of a file,
   * decided 06/12/2026). Needs `fill`: the table measures the box it fills for the list's height.
   */
  virtual?: boolean
  rowClassName?: TableProps<T>['rowClassName']
  /**
   * Decided 16/12/2026 (owner, table layout B): a row that needs someone to act now is tinted as a
   * whole, `alert` for what is late (a lead past its contact deadline).
   */
  rowTone?: (row: T) => 'alert' | null | undefined
  onRow?: TableProps<T>['onRow']
  className?: string
}

const TO_ANTD = { asc: 'ascend', desc: 'descend' } as const

/**
 * The app's table: Ant Design's Table in a frame, rules between every cell, a grey header, the pager
 * (`Pagination`) of the list below it. Pages render their own empty state, so this never shows antd's.
 */
export function DataTable<T extends object>({ columns: given, rows, rowKey, minWidth, loading = false, fill = true, summary, pinned, sort, rowSelection: givenSelection, expandable: givenExpandable, virtual = false, rowClassName: givenRowClassName, rowTone, onRow, className }: DataTableProps<T>) {
  const rowClassName: TableProps<T>['rowClassName'] = rowTone
    ? (row, index, indent) => {
        const given = typeof givenRowClassName === 'function' ? givenRowClassName(row, index, indent) : givenRowClassName
        const tone = rowTone(row)
        return [given, tone && `is-${tone}`].filter(Boolean).join(' ')
      }
    : givenRowClassName
  // Decided 04/12/2026 (owner): columns stay fixed while the table scrolls sideways on a desktop
  // screen only; below it (the sidebar's drawer width) every column scrolls with the rest
  const mobile = useIsMobile()
  const columns = mobile ? given.map(({ fixed: _fixed, ...column }) => column) : given
  const rowSelection = mobile && givenSelection ? { ...givenSelection, fixed: false } : givenSelection
  const expandable = mobile && givenExpandable ? { ...givenExpandable, fixed: false } : givenExpandable
  // A column inside a group (the lead tracking sheet, 15/12/2026) sorts as a top-level one does
  const withSort = (list: DataColumns<T>): DataColumns<T> =>
    !sort
      ? list
      : list.map((column) =>
          'children' in column && column.children
            ? { ...column, children: withSort(column.children) }
            : column.key === sort.key || sort.keys?.includes(String(column.key))
              ? { ...column, sorter: true, sortDirections: ['descend', 'ascend'] as const, sortOrder: column.key === sort.key && sort.order ? TO_ANTD[sort.order] : null, showSorterTooltip: false }
              : column,
        )
  const sorted = withSort(columns)
  const frame = useRef<HTMLDivElement>(null)
  // A virtual list needs its height in pixels: the box the table fills, less its header row
  const [listHeight, setListHeight] = useState(400)
  useEffect(() => {
    const element = frame.current
    if (!virtual || !element) return
    const measure = () => {
      const head = element.querySelector<HTMLElement>('.ant-table-header')?.getBoundingClientRect().height ?? 0
      setListHeight(Math.max(160, Math.floor(element.getBoundingClientRect().height - head)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [virtual])
  // The horizontal scrollbar runs only under the columns that move, not under fixed ones (index.css)
  useEffect(() => {
    const element = frame.current
    if (!element) return
    const measure = () => {
      const width = (selector: string) => [...element.querySelectorAll<HTMLElement>(`.ant-table-thead > tr > th${selector}:not(.ant-table-cell-scrollbar)`)].reduce((sum, cell) => sum + cell.getBoundingClientRect().width, 0)
      element.style.setProperty('--fix-start', `${width('.ant-table-cell-fix-start')}px`)
      element.style.setProperty('--fix-end', `${width('.ant-table-cell-fix-end')}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    const head = element.querySelector('.ant-table-thead')
    if (head) observer.observe(head)
    return () => {
      observer.disconnect()
    }
    // Set up again only when the columns change; the observer follows size changes in between
  }, [columns.length, mobile])
  return (
    <div ref={frame} className={cn('data-grid', fill && 'is-fill', loading && 'is-loading', className)} aria-busy={loading}>
      <Table<T>
        bordered
        columns={sorted as DataColumns<T>}
        dataSource={rows as T[]}
        rowKey={rowKey}
        pagination={false}
        tableLayout="fixed"
        // A list's header stays while its rows scroll; the height comes from the card (index.css)
        scroll={{ x: minWidth ?? 'max-content', y: virtual ? listHeight : fill ? 400 : undefined }}
        virtual={virtual}
        rowSelection={rowSelection}
        expandable={expandable}
        rowClassName={rowClassName}
        onRow={onRow}
        locale={{ emptyText: ' ' }}
        summary={
          summary || pinned?.length
            ? () => (
                <Table.Summary fixed="bottom">
                  {pinned?.map((item, rowIndex) => (
                    <Table.Summary.Row
                      key={rowIndex}
                      className={cn(`is-${item.tone}`, item.onClick && 'cursor-pointer', item.selected && 'is-selected')}
                      onClick={item.onClick}
                    >
                      {leavesOf(columns).map((column, index) => {
                        const dataIndex = 'dataIndex' in column ? column.dataIndex : undefined
                        const value = typeof dataIndex === 'string' ? (item.row as Record<string, unknown>)[dataIndex] : undefined
                        return (
                          <Table.Summary.Cell key={String(column.key ?? index)} index={index} align={column.align}>
                            {column.render ? (column.render(value, item.row, index) as ReactNode) : (value as ReactNode)}
                          </Table.Summary.Cell>
                        )
                      })}
                    </Table.Summary.Row>
                  ))}
                  {summary && <Table.Summary.Row className="is-total">{summary}</Table.Summary.Row>}
                </Table.Summary>
              )
            : undefined
        }
        onChange={(_pagination, _filters, sorter) => {
          if (!sort) return
          const one = Array.isArray(sorter) ? sorter[0] : sorter
          sort.onChange(one?.order === 'ascend' ? 'asc' : one?.order === 'descend' ? 'desc' : null, String(one?.columnKey ?? sort.key))
        }}
      />
    </div>
  )
}
