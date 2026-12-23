import { useMe } from '../auth/useMe'
import { ScreenCard } from '../components/ScreenCard'
import { Container, PageHeader } from '../components/ui'
import { t } from '../i18n'
import { SETTINGS_ITEMS } from '../lib/nav'

/** The person's own settings, one card per screen; the sidebar has a single "Cài đặt" entry for it. */
export function SettingsPage() {
  const { data: me } = useMe()
  if (!me) return null
  const items = SETTINGS_ITEMS.filter((item) => item.visible(me))

  return (
    <>
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />
      <Container className="flex-none pb-6">
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map(({ to, label, description, icon, chunk }) => (
            <li key={to}>
              <ScreenCard to={to} label={label} description={description} icon={icon} chunk={chunk} />
            </li>
          ))}
        </ul>
      </Container>
    </>
  )
}
