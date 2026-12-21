import { useState } from 'react'
import { t, tDynamic } from '../i18n'
import { CADENCE_UNITS, cadenceDays, cadenceOf } from '../lib/careCadence'
import type { CadenceUnit } from '../lib/careCadence'
import { Input, Select } from './ui'

/**
 * Decided 22/12/2026 (owner): "cập nhật tối thiểu N ngày 1 lần" for one care result, typed as a number
 * of days, weeks or months; empty means no reminder. Saved when the number is left, Enter is pressed
 * or the unit changes; a value out of 1 to 365 days goes back to what was saved.
 */
export function CareCadenceInput({ label, days, disabled, onSave }: { label: string; days: number | null; disabled: boolean; onSave: (days: number | null) => void }) {
  const saved = cadenceOf(days)
  const [amount, setAmount] = useState(saved.amount)
  const [unit, setUnit] = useState<CadenceUnit>(saved.unit)
  const invalid = cadenceDays(amount, unit) === undefined
  const commit = (nextAmount: string, nextUnit: CadenceUnit) => {
    const next = cadenceDays(nextAmount, nextUnit)
    if (next === undefined) {
      setAmount(saved.amount)
      setUnit(saved.unit)
    } else if (next !== days) onSave(next)
  }
  return (
    <div className="flex items-center gap-2">
      <Input
        aria-label={t('catalog.careEveryOf', { label })}
        className="w-28 flex-none tabular-nums"
        inputMode="numeric"
        maxLength={3}
        placeholder={t('catalog.careEveryNone')}
        value={amount}
        disabled={disabled}
        aria-invalid={invalid}
        onChange={(event) => setAmount(event.target.value)}
        onBlur={() => commit(amount, unit)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') setAmount(saved.amount)
        }}
      />
      <Select
        aria-label={t('catalog.careEveryUnitOf', { label })}
        className="w-28 flex-none"
        value={unit}
        disabled={disabled}
        onChange={(event) => {
          const next = event.target.value as CadenceUnit
          setUnit(next)
          if (amount.trim()) commit(amount, next)
        }}
      >
        {CADENCE_UNITS.map((value) => (
          <option key={value} value={value}>
            {tDynamic(`catalog.careEveryUnit.${value}`, value)}
          </option>
        ))}
      </Select>
    </div>
  )
}
