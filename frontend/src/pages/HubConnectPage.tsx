import { useMutation } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { useMe } from '../auth/useMe'
import { AuthLayout } from '../components/AuthLayout'
import { Alert, Button, Field, FormError, Input, LinkButton } from '../components/ui'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { readHubRequest } from '../lib/hubConnect'

/**
 * Decided 22/12/2026 (owner): the marketing hub is a project of its own, and people sign in to it
 * with their CRM account. It sends them here; one press sends them back with a code.
 */
export function HubConnectPage() {
  const { data: me } = useMe()
  const [params] = useSearchParams()
  const request = readHubRequest(params)
  const go = useMutation({
    mutationFn: (body: NonNullable<typeof request>) => api.post<{ url: string }>('/auth/hub/codes', body),
    // Replaced, so Back from the hub does not land on a spent request
    onSuccess: ({ url }) => window.location.replace(url),
  })
  const refusal = !request ? t('hubConnect.badLink') : !me?.tenant ? t('hubConnect.noGa') : null

  return (
    <AuthLayout title={t('hubConnect.title')} subtitle={t('hubConnect.subtitle')}>
      {refusal ? (
        <Alert className="mb-4">{refusal}</Alert>
      ) : (
        <>
          <Field label={t('hubConnect.account')} htmlFor="hub-account">
            <Input id="hub-account" readOnly value={`${me!.user.name} (${me!.user.email})`} />
          </Field>
          <Field label={t('hubConnect.ga')} htmlFor="hub-ga">
            <Input id="hub-ga" readOnly value={me!.tenant!.name} />
          </Field>
          <p className="text-caption text-ink-body">{t('hubConnect.shares')}</p>
          <FormError message={go.isError ? errorMessage(go.error) : undefined} />
          {/* Stays busy after success, until the browser has left */}
          <Button className="w-full" disabled={go.isPending || go.isSuccess} onClick={() => go.mutate(request!)}>
            {t('hubConnect.continue')}
          </Button>
        </>
      )}
      <LinkButton to="/" variant="ghost" className="mt-2 w-full">
        {t('hubConnect.back')}
      </LinkButton>
    </AuthLayout>
  )
}
