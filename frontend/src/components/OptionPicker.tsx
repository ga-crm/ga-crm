import { useState } from 'react'
import type { Ref } from 'react'
import { t } from '../i18n'
import { normalizeName } from '../lib/agentTree'
import { useLeadOptions } from '../lib/leadOptions'
import type { LeadOptionKind } from '../lib/types'
import { OptionIcon } from './OptionIcon'
import { PickField } from './ui'
import type { PickOption } from './ui'

/**
 * One of the GA's shown values, picked from the list only: typing filters it. Decided 22/12/2026
 * (owner), for every list of the GA: only the GA director and Admin add values, on "Danh mục" and
 * "Nguồn gốc lead", and the API refuses any other (`unknown_option`).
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
  /** A first option that clears an optional field. */
  emptyLabel?: string
  /** What the list says when the GA has no value to pick yet. */
  noneText?: string
  ref?: Ref<HTMLButtonElement>
}) {
  const catalogue = useLeadOptions()
  const [search, setSearch] = useState('')
  const wanted = normalizeName(search)
  const shown = catalogue.active(kind)
  const options: PickOption[] = shown.filter((option) => !wanted || normalizeName(option.label).includes(wanted)).map((option) => ({ value: option.label, label: option.label, icon: <OptionIcon name={option.icon} className="text-ink-meta" /> }))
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
      searchPlaceholder={t('options.search')}
      empty={shown.length === 0 && noneText ? noneText : t(kind === 'source' ? 'options.noneToPick' : 'options.noneInCatalog')}
      onChange={(next) => {
        setSearch('')
        onChange(next)
      }}
      onBlur={onBlur}
      invalid={invalid}
    />
  )
}
