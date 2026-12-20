import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { tDynamic } from '../i18n'
import { queries } from './queries'
import type { LeadOption, LeadOptionKind } from './types'

export interface LeadCatalogue {
  /** The catalogue has loaded, so `has` can be trusted. */
  ready: boolean
  /** The GA's catalogue holds this code, hidden or not (CLAUDE.md rule 11: what a filter may send). */
  has: (kind: LeadOptionKind, code: string) => boolean
  /** Shown values, in the GA's order: what a picker offers (OPT-8). */
  active: (kind: LeadOptionKind) => LeadOption[]
  /** Every value, hidden ones too: what a filter offers, since old leads still carry them. A merged value is left out: its leads moved. */
  all: (kind: LeadOptionKind) => LeadOption[]
  /** OPT-9: the GA's label for a code; the code itself when the catalogue does not know it. */
  label: (kind: LeadOptionKind, code: string) => string
  /** Decided 29/11/2026: the icon the GA gave a value, by its code or its label (sources are stored as words). */
  icon: (kind: LeadOptionKind, value: string) => string | null
}

/** The fallback keeps system codes readable while the catalogue loads; text lists store the words themselves. */
const FALLBACK_KEY: Partial<Record<LeadOptionKind, string>> = { interest: 'interest', care_status: 'care' }

export function useLeadOptions(): LeadCatalogue {
  const { data } = useQuery(queries.leadOptions())
  return useMemo(() => {
    const items = data?.items ?? []
    const byKey = new Map(items.map((item) => [`${item.kind}:${item.code}`, item]))
    const byLabel = new Map(items.map((item) => [`${item.kind}:${item.label}`, item]))
    return {
      ready: !!data,
      has: (kind, code) => byKey.has(`${kind}:${code}`),
      all: (kind) => items.filter((item) => item.kind === kind && !item.mergedInto),
      active: (kind) => items.filter((item) => item.kind === kind && item.active),
      label: (kind, code) => byKey.get(`${kind}:${code}`)?.label ?? (FALLBACK_KEY[kind] ? tDynamic(`${FALLBACK_KEY[kind]}.${code}`, code) : code),
      icon: (kind, value) => (byKey.get(`${kind}:${value}`) ?? byLabel.get(`${kind}:${value}`))?.icon ?? null,
    }
  }, [data])
}
