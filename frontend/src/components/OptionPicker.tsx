import { useState } from 'react'
import type { Ref } from 'react'
import { t } from '../i18n'
import { normalizeName } from '../lib/agentTree'
import { useKeepsLostReasons, useLeadOptions } from '../lib/leadOptions'
import type { LeadOptionKind } from '../lib/types'
import { OptionIcon } from './OptionIcon'
import { PickField } from './ui'
import type { PickOption } from './ui'

/**
 * One of the GA's shown values (a lead source or lost reason), picked from the list only
 * (`pickOnly`): decided 29/11/2026, only the GA director adds sources, on "Nguồn gốc lead"; decided
 * 10/12/2026, only the GA director and Admin add lost reasons, on "Danh mục".
 * Built on the app's own picker rather than a browser `datalist`, whose arrow and pop-up follow
 * the operating system instead of the theme (26/11/2026).
 */
export function OptionPicker({
  kind,
  id,
  label,
  value,
  onChange,
  onBlur,
  invalid,
  placeholder,
  maxLength,
  pickOnly = false,
  emptyLabel,
  noneText,
  ref,
}: {
  kind: LeadOptionKind
  id?: string
  label: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  invalid?: boolean
  placeholder: string
  maxLength: number
  /** Only the GA's values: typing filters the list and adds nothing. */
  pickOnly?: boolean
  /** A first option that clears an optional field. */
  emptyLabel?: string
  /** What the list says when the GA has no value to pick yet. */
  noneText?: string
  ref?: Ref<HTMLButtonElement>
}) {
  const catalogue = useLeadOptions()
  const [search, setSearch] = useState('')
  const typed = search.trim().slice(0, maxLength)
  const wanted = normalizeName(typed)
  const shown = catalogue.active(kind)
  const options: PickOption[] = shown.filter((option) => !wanted || normalizeName(option.label).includes(wanted)).map((option) => ({ value: option.label, label: option.label, icon: <OptionIcon name={option.icon} className="text-ink-meta" /> }))
  // A value the GA does not list yet is offered first, as it was typed
  if (!pickOnly && typed && !shown.some((option) => normalizeName(option.label) === wanted)) options.unshift({ value: typed, label: t('options.useTyped', { label: typed }) })
  if (emptyLabel !== undefined && !search && value) options.unshift({ value: '', label: emptyLabel })
  return (
    <PickField
      ref={ref}
      id={id}
      label={label}
      value={value}
      valueLabel={value || undefined}
      placeholder={placeholder}
      options={options}
      search={search}
      onSearchChange={setSearch}
      searchPlaceholder={t(pickOnly ? 'options.search' : 'options.searchOrType')}
      empty={shown.length === 0 && noneText ? noneText : t(pickOnly ? 'options.noneToPick' : 'options.typeToAdd')}
      onChange={(next) => {
        setSearch('')
        onChange(next)
      }}
      onBlur={onBlur}
      invalid={invalid}
    />
  )
}

/**
 * Decided 10/12/2026 (owner): a lost reason is picked from the GA's list; nobody types a new one
 * here. The GA director and Admin add reasons on "Danh mục > Lý do chốt xịt".
 */
export function LostReasonPicker({ id, value, onChange, invalid }: { id: string; value: string; onChange: (value: string) => void; invalid?: boolean }) {
  const keeps = useKeepsLostReasons()
  return (
    <OptionPicker
      kind="lost_reason"
      id={id}
      label={t('leads.lostReason')}
      maxLength={500}
      pickOnly
      noneText={t(keeps ? 'leads.lostReasonNoneKeeper' : 'leads.lostReasonNone')}
      invalid={invalid}
      placeholder={t('leads.lostReasonPick')}
      value={value}
      onChange={onChange}
    />
  )
}
