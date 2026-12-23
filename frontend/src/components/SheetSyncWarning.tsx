import { useQuery } from '@tanstack/react-query'
import { ExternalLink, Sheet } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { t } from '../i18n'
import { errorMessage } from '../lib/api'
import { dismissSheetWarning, inTrouble, nextStep, sheetFailure, useSheetWarning } from '../lib/googleSheet'
import type { SheetKind, SheetLink, SheetProblem } from '../lib/googleSheet'
import { canSyncClientSheet, canSyncSheet } from '../lib/nav'
import { queries } from '../lib/queries'
import type { Me } from '../lib/types'
import { DataTable } from './DataTable'
import { SheetHandovers } from './SheetHandovers'
import { Alert, Badge, Dialog, DialogBody, DialogFooter, LinkButton, Spinner } from './ui'

const SHEETS: { kind: SheetKind; page: string; canSync: (me: Me) => boolean }[] = [
  { kind: 'LEADS', page: '/leads/google-sheet', canSync: canSyncSheet },
  { kind: 'CLIENTS', page: '/clients/google-sheet', canSync: canSyncClientSheet },
]

/** Decided 23/12/2026 (owner): where each problem is, with a link that opens the sheet on the cell. */
export function SheetProblemsDialog({ link, open, onClose }: { link: SheetLink; open: boolean; onClose: () => void }) {
  const blocked = link.status === 'BLOCKED'
  const problems = useQuery({ ...queries.googleSheetProblems(link.kind, link.importId ?? ''), enabled: open && blocked })
  const total = problems.data?.total ?? 0
  const handovers = problems.data?.handovers
  const more = total - (problems.data?.items.length ?? 0)
  return (
    <Dialog icon={Sheet} size="lg" open={open} onClose={onClose} title={blocked ? t('googleSheet.blockedTitle') : t('googleSheet.failedTitle')} description={`${link.title} / ${link.tabName}`}>
      <DialogBody className="space-y-3">
        {!blocked && <Alert>{sheetFailure(link)}</Alert>}
        {blocked && (
          <>
            <Alert>{total > 0 ? `${t('googleSheet.blockedText', { count: total })} ${nextStep(link)}` : t('googleSheet.blockedShort')}</Alert>
            {problems.isPending && <Spinner />}
            {problems.isError && <Alert>{errorMessage(problems.error)}</Alert>}
            {!!handovers?.items.length && <SheetHandovers key={link.importId} link={link} {...handovers} />}
            {!!handovers?.items.length && total > 0 && <h3 className="text-link font-semibold text-ink">{t('googleSheet.toFix', { count: total })}</h3>}
            {problems.data && total > 0 && (
              <DataTable<SheetProblem & { key: number }>
                rows={problems.data.items.map((item, key) => ({ ...item, key }))}
                rowKey="key"
                fill={false}
                minWidth={240}
                columns={[
                  {
                    key: 'cell',
                    title: t('googleSheet.cell'),
                    width: 80,
                    render: (_value, item) => (
                      <a href={item.url} target="_blank" rel="noreferrer" aria-label={t('googleSheet.openCell', { cell: item.cell })} className="inline-flex items-center gap-1 font-medium text-primary-deep underline">
                        {item.cell}
                        <ExternalLink aria-hidden size={13} />
                      </a>
                    ),
                  },
                  {
                    // One column, so a phone shows what is wrong without scrolling sideways
                    key: 'message',
                    title: t('googleSheet.message'),
                    width: 200,
                    render: (_value, item) => (
                      <div className="space-y-1 whitespace-normal">
                        <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                          {item.column ?? t('googleSheet.wholeRow')}
                          <Badge tone={item.severity === 'error' ? 'danger' : 'warning'}>{t(item.severity === 'error' ? 'googleSheet.error' : 'googleSheet.warning')}</Badge>
                        </p>
                        <p>{item.message}</p>
                      </div>
                    ),
                  },
                ]}
              />
            )}
            {more > 0 && <p className="text-caption text-ink-meta">{t('googleSheet.more', { count: more })}</p>}
          </>
        )}
      </DialogBody>
      <DialogFooter>
        {blocked && link.importId && (
          <LinkButton to={`/imports/${link.importId}`} variant="secondary">
            {t('googleSheet.openRows')}
          </LinkButton>
        )}
        <LinkButton href={link.link} newTab variant="primary">
          <ExternalLink aria-hidden size={16} />
          {t('googleSheet.openSheet')}
        </LinkButton>
      </DialogFooter>
    </Dialog>
  )
}

/**
 * Decided 23/12/2026 (owner): the warning that pops up on any screen when the automatic sync stops,
 * once per problem, for whoever runs it (the GA director and Admin). The sheet's own page shows it
 * itself.
 */
export function SheetSyncWarning({ me }: { me: Me }) {
  return SHEETS.filter(({ canSync }) => canSync(me)).map(({ kind, page }) => <Warning key={kind} kind={kind} page={page} />)
}

function Warning({ kind, page }: { kind: SheetKind; page: string }) {
  const { pathname } = useLocation()
  const link = useQuery(queries.googleSheet(kind)).data?.link
  const fresh = useSheetWarning(link)
  if (!inTrouble(link) || pathname === page) return null
  return <SheetProblemsDialog link={link} open={fresh} onClose={() => dismissSheetWarning(link)} />
}
