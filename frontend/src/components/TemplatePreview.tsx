import { useQuery } from '@tanstack/react-query'
import { Columns3 } from 'lucide-react'
import { useState } from 'react'
import { t } from '../i18n'
import { sheetLabel } from '../lib/importLabels'
import { readWorkbook } from '../lib/spreadsheet'
import { templateSheets } from '../lib/templatePreview'
import type { TemplateColumnPreview } from '../lib/templatePreview'
import { useUrlState } from '../lib/useUrlState'
import { DataTable } from './DataTable'
import { Alert, Button, Dialog, DialogBody, DialogFooter, NotSet, Segmented, Spinner, TruncatedText } from './ui'

/**
 * Decided 04/12/2026 (owner): "Xem các cột" next to "Tải file mẫu": the columns of the template, read
 * from the very file the button downloads, so what it shows cannot drift from it. The dialog is in
 * the URL (`?columns=1`), so a reload keeps it open.
 */
export function TemplatePreview({ url: fileUrl }: { url: string }) {
  const url = useUrlState()
  const open = url.get('columns') === '1'
  const [chosen, setChosen] = useState<string | null>(null)
  const preview = useQuery({
    queryKey: ['templatePreview', fileUrl],
    queryFn: async ({ signal }) => {
      const response = await fetch(fileUrl, { credentials: 'same-origin', signal })
      if (!response.ok) throw new Error(t('imports.templatePreviewFailed'))
      return templateSheets(readWorkbook(await response.arrayBuffer()))
    },
    enabled: open,
    staleTime: 5 * 60_000,
  })
  const sheets = preview.data ?? []
  const sheet = sheets.find((item) => item.name === chosen) ?? sheets[0]

  return (
    <>
      <Button variant="secondary" onClick={() => url.set({ columns: 1 }, { push: true })}>
        <Columns3 aria-hidden size={16} />
        {t('imports.templatePreview')}
      </Button>
      <Dialog size="lg" title={t('imports.templatePreviewTitle')} description={t('imports.templatePreviewHint')} open={open} onClose={() => url.set({ columns: null })}>
        <DialogBody className="pb-5">
          {preview.isPending && <Spinner />}
          {preview.isError && <Alert>{t('imports.templatePreviewFailed')}</Alert>}
          {sheet && (
            <div className="flex flex-col gap-3">
              {sheets.length > 1 && <Segmented label={t('imports.templateSheet')} value={sheet.name} options={sheets.map((item) => ({ value: item.name, label: sheetLabel(item.name) }))} onValueChange={setChosen} className="flex-wrap" />}
              <p className="text-caption text-ink-meta">{t('imports.templateColumnCount', { count: sheet.columns.length, row: sheet.headerRow })}</p>
              {/* A list inside a modal keeps a fixed height and scrolls on its own */}
              <div className="h-[min(48dvh,420px)] overflow-y-auto">
                <DataTable<TemplateColumnPreview>
                  fill={false}
                  rows={sheet.columns}
                  rowKey="letter"
                  // Fits a phone: the letter keeps its width, name and example share the rest
                  minWidth={260}
                  columns={[
                    { key: 'letter', title: t('imports.templateColumn'), width: 68, className: 'tabular-nums text-ink-meta', render: (_value, column) => column.letter },
                    { key: 'header', title: t('imports.templateHeader'), render: (_value, column) => <TruncatedText text={column.header} className="font-medium text-ink" /> },
                    { key: 'example', title: t('imports.templateExample'), render: (_value, column) => (column.example ? <TruncatedText text={column.example} /> : <NotSet />) },
                  ]}
                />
              </div>
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => url.set({ columns: null })}>
            {t('common.close')}
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  )
}
