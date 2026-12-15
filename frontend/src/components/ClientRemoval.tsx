import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { ConfirmDialog, RowMenu } from './ui'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'

/**
 * Decided 11/12/2026 (owner): the GA director or Admin deletes a client for good, with the policies
 * that name the client as holder or main insured person. The confirmation counts what goes first.
 */
export function ClientRemoval({ clientId, name }: { clientId: string; name: string }) {
  // A destructive confirmation stays out of the URL (ga-crm-ui)
  const [open, setOpen] = useState(false)
  return (
    <>
      <RowMenu label={t('common.more')} items={[{ label: t('clients.delete'), danger: true, icon: Trash2, onSelect: () => setOpen(true) }]} />
      <ClientRemovalDialog clientId={clientId} name={name} open={open} onClose={() => setOpen(false)} />
    </>
  )
}

/**
 * The confirmation of deleting a client, with what goes with it counted first. Decided 16/12/2026
 * (owner, client list layout A): also opened from a row's menu in the client list, which stays put.
 */
export function ClientRemovalDialog({ clientId, name, open, onClose, stay }: { clientId: string; name: string; open: boolean; onClose: () => void; /** Stay on the page after deleting (a list) rather than going to the list. */ stay?: boolean }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const setOpen = (next: boolean) => {
    if (!next) onClose()
  }
  const impact = useQuery({ ...queries.clientRemoval(clientId), enabled: open })
  const remove = useMutation({
    mutationFn: () => api.delete(`/clients/${clientId}`),
    onSuccess: async () => {
      setOpen(false)
      toast.success(t('toast.clientDeleted', { name }), t('toast.clientDeletedDetail'))
      if (!stay) await navigate('/clients', { replace: true })
      await queryClient.invalidateQueries({ queryKey: keys.clients })
      await queryClient.invalidateQueries({ queryKey: keys.leads })
    },
  })
  const counts = impact.data
  const message = !open
    ? null
    : counts
      ? t('clients.deleteConfirm', {
          name,
          policies: counts.policies,
          applications: counts.applications,
          notes: counts.notes,
          tasks: counts.tasks,
          leads: counts.leads,
        })
      : impact.isError
        ? errorMessage(impact.error)
        : t('clients.deleteCounting')
  return (
    <>
      <ConfirmDialog
        message={message}
        danger
        pending={remove.isPending || !counts}
        error={remove.isError ? errorMessage(remove.error) : undefined}
        onConfirm={() => counts && remove.mutate()}
        onClose={() => {
          setOpen(false)
          remove.reset()
        }}
      />
    </>
  )
}
