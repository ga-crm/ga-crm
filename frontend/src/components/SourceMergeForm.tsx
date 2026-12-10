import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { DialogForm, Field, Select } from './ui'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { toast } from '../lib/toast'
import type { LeadOption } from '../lib/types'

/** Decided 10/12/2026: a file source moves into another one; the default sources come first. */
export function SourceMergeForm({ source, defaults, others, onDone, onClose }: { source: LeadOption & { leads: number }; defaults: LeadOption[]; others: LeadOption[]; onDone: () => Promise<unknown>; onClose: () => void }) {
  const [targetId, setTargetId] = useState('')
  const [touched, setTouched] = useState(false)
  const target = [...defaults, ...others].find((item) => item.id === targetId)
  const merge = useMutation({
    mutationFn: () => api.post<{ leads: number }>(`/lead-options/${source.id}/merge`, { targetId }),
    onSuccess: async (result) => {
      await onDone()
      onClose()
      toast.success(t('toast.sourceMerged', { label: source.label, target: target?.label ?? '' }), t('toast.sourceMergedDetail', { count: result.leads }))
    },
  })
  const missing = touched && !targetId
  return (
    <DialogForm
      onSubmit={(event) => {
        event.preventDefault()
        setTouched(true)
        if (targetId) merge.mutate()
      }}
      onCancel={onClose}
      submitLabel={t('sources.mergeSubmit')}
      pending={merge.isPending}
      error={merge.isError ? errorMessage(merge.error) : undefined}
    >
      <p className="mb-3 text-caption text-ink-meta">{t('sources.mergeHint', { label: source.label, count: source.leads })}</p>
      <Field label={t('sources.mergeTarget')} htmlFor="merge-target" required error={missing ? t('sources.mergeRequired') : undefined}>
        <Select id="merge-target" value={targetId} aria-invalid={missing} onChange={(event) => setTargetId(event.target.value)} onBlur={() => setTouched(true)}>
          <option value="">{t('sources.mergePick')}</option>
          <optgroup label={t('sources.view.default', { count: defaults.length })}>
            {defaults.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </optgroup>
          {others.length > 0 && (
            <optgroup label={t('sources.view.file', { count: others.length })}>
              {others.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </optgroup>
          )}
        </Select>
      </Field>
    </DialogForm>
  )
}
