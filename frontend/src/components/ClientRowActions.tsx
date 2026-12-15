import { useQuery } from '@tanstack/react-query'
import { Eye, FilePlus2, MessageSquareText, Pencil, Trash2, UserPen } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { runsGa } from '../auth/access'
import { useMe } from '../auth/useMe'
import { t } from '../i18n'
import { errorMessage } from '../lib/api'
import { queries } from '../lib/queries'
import { useUrlState } from '../lib/useUrlState'
import { EditClientForm } from './ClientForms'
import { ClientRemovalDialog } from './ClientRemoval'
import { Alert, Dialog, DialogBody, IconLink, RowMenu, Spinner } from './ui'
import type { RowMenuItem } from './ui'

/** The width of the actions column of a client list: the eye and the menu side by side. */
export const CLIENT_ACTIONS_WIDTH = 104

/**
 * Decided 10/12/2026 (owner): a row's "Sửa" edits the client over the list, the form of the client
 * page, without leaving it. The client is fetched by the id in the URL (`editClient`), so a reload
 * keeps it open. Rendered once by the page.
 */
export function EditClientDialog() {
  const url = useUrlState()
  const id = url.get('editClient') || null
  const onClose = () => url.set({ editClient: null })
  const client = useQuery({ ...queries.client(id ?? ''), enabled: !!id })
  const detail = id ? client.data : undefined
  return (
    <Dialog size="xl" title={detail ? t('clients.editTitle', { name: detail.client.name }) : t('contracts.editClient')} open={!!id} onClose={onClose}>
      {detail?.canEdit ? (
        <EditClientForm key={detail.client.id} detail={detail} onClose={onClose} />
      ) : (
        <DialogBody className="pb-4">
          {client.isError ? <Alert>{errorMessage(client.error)}</Alert> : detail ? <Alert>{t('errors.forbidden')}</Alert> : <Spinner />}
        </DialogBody>
      )}
    </Dialog>
  )
}

/**
 * Decided 16/12/2026 (owner, client list layout A): a client's actions in a list, as on the lead list:
 * the eye opens the client, the menu edits them, adds a policy, writes a note or a contact, and, for
 * the GA director and Admin, deletes them. The API checks each again (PERM-4).
 */
export function ClientRowActions({ clientId, name, canEdit }: { clientId: string; name: string; canEdit: boolean }) {
  const { data: me } = useMe()
  const url = useUrlState()
  const navigate = useNavigate()
  // A destructive confirmation stays out of the URL (ga-crm-ui)
  const [removing, setRemoving] = useState(false)
  const page = `/clients/${clientId}`
  const items: RowMenuItem[] = [
    ...(canEdit
      ? [
          { label: t('contracts.editClient'), icon: Pencil, onSelect: () => url.set({ editClient: clientId }, { push: true }) },
          { label: t('clients.addPolicy'), icon: FilePlus2, onSelect: () => void navigate(`${page}?policy=new`) },
        ]
      : []),
    { label: t('clients.rowNotes'), icon: MessageSquareText, onSelect: () => void navigate(`${page}?tab=notes`) },
    ...(runsGa(me) ? [{ label: t('clients.delete'), icon: Trash2, danger: true, onSelect: () => setRemoving(true) }] : []),
  ]
  return (
    <span className="inline-flex items-center gap-1">
      <IconLink to={page} label={t('contracts.openClient')}>
        <Eye className="size-4" aria-hidden />
      </IconLink>
      <RowMenu label={t('clients.rowActions', { name })} icon={UserPen} items={items} />
      {removing && <ClientRemovalDialog clientId={clientId} name={name} open onClose={() => setRemoving(false)} stay />}
    </span>
  )
}
