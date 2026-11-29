import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert, Button, Card, PageHeader, Spinner, Checkbox } from '../components/ui'
import { DataTable } from '../components/DataTable'
import { t, tDynamic } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys, queries } from '../lib/queries'
import { toast } from '../lib/toast'
import { CONFIGURABLE_ROLES } from '../lib/types'
import type { Grants } from '../lib/types'

/** Section 16.14 */
export function PermissionsPage() {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<Grants | null>(null)

  const matrix = useQuery(queries.permissions())
  const grants = draft ?? matrix.data?.grants

  const save = useMutation({
    mutationFn: (next: Grants) => api.put('/permissions', { grants: next }),
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: keys.permissions }), queryClient.invalidateQueries({ queryKey: keys.me })])
      setDraft(null)
      toast.success(t('toast.permissionsSaved'), t('toast.permissionsSavedDetail'))
    },
    onError: (error) => toast.error(t('toast.permissionsFailed'), errorMessage(error)),
  })

  const toggle = (role: keyof Grants, permission: string) => {
    if (!grants) return
    const current = grants[role]
    setDraft({
      ...grants,
      [role]: current.includes(permission) ? current.filter((item) => item !== permission) : [...current, permission],
    })
  }

  return (
    <>
      <PageHeader
        title={t('permissions.title')}
        subtitle={t('permissions.subtitle')}
        action={
          <Button disabled={!draft || save.isPending} onClick={() => draft && save.mutate(draft)}>
            {t('common.save')}
          </Button>
        }
      />
      <Card className="pb-3">
        {matrix.isPending && <Spinner />}
        {matrix.isError && <Alert className="m-4">{errorMessage(matrix.error)}</Alert>}
        {matrix.data && grants && (
          <DataTable<{ permission: string; label: string }>
            rows={matrix.data.catalog.map((permission) => ({ permission, label: tDynamic(`permission.${permission}`, permission) }))}
            rowKey="permission"
            minWidth={760}
            columns={[
              // The permission names its row (a row header, as before)
              { key: 'permission', title: t('permissions.column'), width: 280, fixed: 'left', rowScope: 'row', className: 'font-normal', render: (_value, { label }) => label },
              ...CONFIGURABLE_ROLES.map((role) => ({
                key: role,
                title: tDynamic(`role.${role}`, role),
                width: 120,
                align: 'center' as const,
                render: (_value: unknown, { permission, label }: { permission: string; label: string }) => (
                  <Checkbox aria-label={`${tDynamic(`role.${role}`, role)}: ${label}`} checked={grants[role].includes(permission)} onChange={() => toggle(role, permission)} />
                ),
              })),
            ]}
          />
        )}
      </Card>
    </>
  )
}
