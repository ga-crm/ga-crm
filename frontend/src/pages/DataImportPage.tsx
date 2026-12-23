import { History } from 'lucide-react'
import { useMe } from '../auth/useMe'
import { ScreenCard } from '../components/ScreenCard'
import { Container, LinkButton, PageHeader } from '../components/ui'
import { t } from '../i18n'
import { canReadImports, groupHue, IMPORT_ITEMS } from '../lib/nav'

/** Decided 24/12/2026 (owner): every way of bringing data in, by what it brings; the sidebar has one row for it. */
export function DataImportPage() {
  const { data: me } = useMe()
  if (!me) return null
  const items = IMPORT_ITEMS.filter((item) => item.visible(me))
  const sections = [...new Set(items.map((item) => item.section))]

  return (
    <>
      <PageHeader
        title={t('nav.dataImport')}
        subtitle={t('dataImport.hint')}
        action={
          canReadImports(me) && (
            <LinkButton to="/imports" variant="secondary">
              <History aria-hidden size={16} />
              {t('nav.imports')}
            </LinkButton>
          )
        }
      />
      <Container className="flex-none space-y-6 pb-6">
        {sections.map((section) => (
          <section key={section} aria-label={t(section)}>
            <h2 className="mb-2 text-nav font-medium text-ink-meta">{t(section)}</h2>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {items
                .filter((item) => item.section === section)
                .map((item) => (
                  <li key={item.to}>
                    <ScreenCard to={item.to} label={item.label} description={item.description} icon={item.icon} chunk={item.chunk} hue={groupHue(item)} />
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </Container>
    </>
  )
}
