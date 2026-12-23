import { useSyncExternalStore } from 'react'
import { t, tDynamic } from '../i18n'

/**
 * Decided 23/12/2026 (owner), and 24/12/2026 for clients: the GA's Google Sheets
 * (`imports/google-sheet/:kind` of the API).
 */
export type SheetKind = 'LEADS' | 'CLIENTS'

export const sheetApi = (kind: SheetKind) => `/imports/google-sheet/${kind.toLowerCase()}`

export type SheetLinkStatus = 'IDLE' | 'CHECKED' | 'OK' | 'BLOCKED' | 'FAILED'

export interface SheetLink {
  kind: SheetKind
  link: string
  title: string
  tabId: number
  tabName: string
  headerRow: number
  columns: { field: string; header: string; index: number }[]
  agents: { value: string; agentCode: string | null }[]
  enabled: boolean
  ownerName: string
  running: boolean
  status: SheetLinkStatus
  errorCode: string | null
  /** The columns that are gone, for `google_sheet_columns` */
  errorDetail: string | null
  problemSince: string | null
  importId: string | null
  lastRunAt: string | null
  lastSuccessAt: string | null
  /** IMP-26: edited rows the CRM kept its own data for, the first ones with their link */
  keptTotal: number
  keptRows: { row: number; url: string }[]
}

export interface SheetState {
  /** The address to share the sheet with; null when the server has no Google key */
  email: string | null
  link: SheetLink | null
}

export interface SheetProblem {
  row: number
  /** As Google Sheets names it: D12 */
  cell: string
  column: string | null
  message: string
  severity: 'error' | 'warning'
  /** Opens the sheet on the cell */
  url: string
}

/** A policy that changes agents, or a client one more agent would look after (decided 24/12/2026). */
export interface SheetHandover {
  id: string
  policyNo: string | null
  clientCode: string
  clientName: string
  from: string[]
  to: string[]
  cell: string
  url: string
}

export interface SheetProblems {
  items: SheetProblem[]
  total: number
  handovers: { items: SheetHandover[]; canConfirm: boolean }
}

/** What reading a pasted link gives, for the mapping (IMP-23, IMP-24). */
export interface SheetRead {
  title: string
  tabs: { id: number; name: string }[]
  tabId: number
  headerRow: number
  rows: { row: number; text: string }[]
  headers: { index: number; header: string }[]
  columns: { field: string; index: number }[]
  agents: { value: string; agentCode: string | null }[]
}

export type SheetMapping = Record<string, number>

const sameHeader = (a: string, b: string) => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase()

/** The columns to show: those saved for this tab, found again by their header, else those matched by name. */
export function mappingOf(read: SheetRead, saved?: Pick<SheetLink, 'tabId' | 'columns'> | null): SheetMapping {
  if (saved?.tabId !== read.tabId) return Object.fromEntries(read.columns.map(({ field, index }) => [field, index]))
  return Object.fromEntries(
    saved.columns.flatMap(({ field, header, index }) => {
      const here = read.headers.filter((item) => sameHeader(item.header, header))
      const found = here.find((item) => item.index === index) ?? here[0]
      return found ? [[field, found.index]] : []
    }),
  )
}

/** The agent of each name: the one picked, else the one saved, else the one the name clearly is. */
export function agentChoicesOf(read: SheetRead, picked: Record<string, string>, saved?: Pick<SheetLink, 'agents'> | null): Record<string, string> {
  const known = new Map(saved?.agents.map(({ value, agentCode }) => [value, agentCode ?? '']))
  return Object.fromEntries(read.agents.map(({ value, agentCode }) => [value, picked[value] ?? known.get(value) ?? agentCode ?? '']))
}

export const inTrouble = (link: SheetLink | null | undefined): link is SheetLink => link?.status === 'BLOCKED' || link?.status === 'FAILED'

/** What happens once the cells are fixed: nothing by itself while the automatic sync is off. */
export const nextStep = (link: SheetLink) => t(link.enabled ? 'googleSheet.nextAuto' : 'googleSheet.nextManual')

/** Why the sheet could not be read, and which columns are gone when that is why. */
export const sheetFailure = (link: SheetLink) =>
  link.errorCode === 'google_sheet_columns' && link.errorDetail ? t('googleSheet.columnsGone', { columns: link.errorDetail }) : tDynamic(`errors.${link.errorCode}`, t('googleSheet.failed'))

/** Google being out of reach passes by itself, so only the sheet's page says it. */
const needsSomeone = (link: SheetLink) => link.errorCode !== 'google_unavailable'

// The warning pops up once per problem on each browser: closing it keeps when the problem began
const keyOf = (kind: SheetKind) => `googleSheetWarning.${kind}`
const listeners = new Set<() => void>()
const seen = new Map<SheetKind, string | null>()

function readSeen(kind: SheetKind): string | null {
  if (!seen.has(kind))
    try {
      seen.set(kind, localStorage.getItem(keyOf(kind)))
    } catch {
      seen.set(kind, null)
    }
  return seen.get(kind) ?? null
}

export function dismissSheetWarning(link: SheetLink) {
  seen.set(link.kind, link.problemSince)
  try {
    if (link.problemSince) localStorage.setItem(keyOf(link.kind), link.problemSince)
  } catch {
    // A blocked storage only shows the warning again after a reload
  }
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** True while a problem of the automatic sync has not been shown to this person yet. */
export const warningIsNew = (link: SheetLink | null | undefined, dismissed: string | null): boolean =>
  inTrouble(link) && link.enabled && needsSomeone(link) && link.problemSince !== dismissed

export function useSheetWarning(link: SheetLink | null | undefined): boolean {
  return warningIsNew(link, useSyncExternalStore(subscribe, () => (link ? readSeen(link.kind) : null)))
}
