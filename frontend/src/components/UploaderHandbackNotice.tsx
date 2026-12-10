import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { Button, ConfirmDialog } from './ui'

/**
 * Decided 10/12/2026 (owner): the leads an agent uploads are that agent's. On the unassigned tab the
 * GA director or Admin sees the leads agents imported before that rule, and hands them back in one step.
 */
export function UploaderHandbackNotice() {
  const queryClient = useQueryClient()
  const handback = useQuery(queries.uploaderHandback())
  const [confirming, setConfirming] = useState(false)
  const apply = useMutation({
    mutationFn: () => api.post<{ assigned: number; agents: number }>('/leads/uploader-handback'),
    onSuccess: async (done) => {
      setConfirming(false)
      await queryClient.invalidateQueries({ queryKey: keys.leads })
      toast.success(t('toast.uploaderHandbackDone', { count: done.assigned, agents: done.agents }))
    },
  })
  const data = handback.data
  if (!data || data.total === 0) return null
  const names = data.items.map((item) => `${item.name} (${item.leads})`)
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-warning-band px-3 py-2 text-caption text-ink-body">
      <span className="min-w-0 flex-1">{t('uploaderHandback.notice', { count: data.total, names: names.slice(0, 3).join(', ') + (names.length > 3 ? ', ...' : '') })}</span>
      <Button variant="ghost" onClick={() => setConfirming(true)}>
        {t('uploaderHandback.action')}
      </Button>
      <ConfirmDialog
        message={confirming ? t('uploaderHandback.confirm', { count: data.total, agents: data.items.length }) : null}
        pending={apply.isPending}
        error={apply.error ? errorMessage(apply.error) : undefined}
        onConfirm={() => apply.mutate()}
        onClose={() => {
          setConfirming(false)
          apply.reset()
        }}
      />
    </div>
  )
}
