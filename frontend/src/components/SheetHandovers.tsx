import { useMutation } from '@tanstack/react-query'
import { ExternalLink, UserCheck } from 'lucide-react'
import { useState } from 'react'
import { t } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { inTrouble, sheetApi } from '../lib/googleSheet'
import type { SheetHandover, SheetLink, SheetState } from '../lib/googleSheet'
import { toast } from '../lib/toast'
import { useAfterSheetRun } from '../lib/useAfterSheetRun'
import { DataTable } from './DataTable'
import { Button, FormError, Notice } from './ui'

const what = (item: SheetHandover) =>
  item.policyNo ? t('googleSheet.handoverPolicy', { policy: item.policyNo, client: item.clientName }) : t('googleSheet.handoverClient', { client: item.clientName || item.clientCode })

/**
 * Decided 24/12/2026 (owner): policies and clients the sheet gives to other agents than the CRM.
 * Only the GA director confirms, picking each one; anyone else sees what is waiting.
 */
export function SheetHandovers({ link, items, canConfirm }: { link: SheetLink; items: SheetHandover[]; canConfirm: boolean }) {
  const afterRun = useAfterSheetRun(link.kind)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const chosen = items.filter((item) => picked.has(item.id))
  const confirm = useMutation({
    mutationFn: () => api.post<SheetState>(`${sheetApi(link.kind)}/handovers`, { importId: link.importId, ids: chosen.map((item) => item.id) }),
    onSuccess: async (state) => {
      const count = chosen.length
      const written = state.link?.status === 'OK'
      await afterRun(state)
      if (inTrouble(state.link)) toast.warning(t('toast.sheetHandedOver', { count }), t('toast.sheetHandedOverBlocked'))
      else toast.success(t('toast.sheetHandedOver', { count }), t(written ? 'toast.sheetHandedOverWritten' : 'toast.sheetHandedOverChecked'))
    },
  })
  const toggle = (ids: string[], on: boolean) =>
    setPicked((current) => {
      const next = new Set(current)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  return (
    <section aria-label={t('googleSheet.handoverTitle', { count: items.length })} className="space-y-3">
      <div>
        <h3 className="text-link font-semibold text-ink">{t('googleSheet.handoverTitle', { count: items.length })}</h3>
        <p className="mt-1 text-caption text-ink-list">{t('googleSheet.handoverHint')}</p>
      </div>
      <DataTable<SheetHandover>
        rows={items}
        rowKey="id"
        fill={false}
        minWidth={240}
        rowSelection={
          canConfirm
            ? {
                columnWidth: 44,
                selectedRowKeys: chosen.map((item) => item.id),
                getCheckboxProps: (item) => ({ 'aria-label': what(item), disabled: confirm.isPending }),
                onSelect: (item, on) => toggle([item.id], on),
                onSelectAll: (on) => toggle(items.map((item) => item.id), on),
              }
            : undefined
        }
        columns={[
          {
            // One column, so a phone shows the whole change beside its tick box
            key: 'change',
            title: t('googleSheet.handoverChange'),
            width: 200,
            render: (_value, item) => (
              <div className="space-y-1 whitespace-normal">
                <p className="font-medium text-ink">{what(item)}</p>
                <p>{t(item.policyNo ? 'googleSheet.handoverFromTo' : 'googleSheet.handoverAdds', { from: item.from.join(', '), to: item.to.join(', ') })}</p>
                <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary-deep underline">
                  {t('googleSheet.openCell', { cell: item.cell })}
                  <ExternalLink aria-hidden size={13} />
                </a>
              </div>
            ),
          },
        ]}
      />
      {canConfirm ? (
        <div>
          <FormError message={confirm.isError ? errorMessage(confirm.error) : undefined} />
          <Button disabled={chosen.length === 0 || confirm.isPending} onClick={() => confirm.mutate()}>
            <UserCheck aria-hidden size={16} />
            {confirm.isPending ? t('googleSheet.handoverConfirming') : t('googleSheet.handoverConfirm', { count: chosen.length })}
          </Button>
        </div>
      ) : (
        <Notice>{t('googleSheet.handoverWaits')}</Notice>
      )}
    </section>
  )
}
