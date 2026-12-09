import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { t } from '../i18n'
import { api, errorMessage } from './api'
import { batches, readProductFile, replacedProducts } from './productFile'
import type { ProductFilePreview } from './productFile'
import { keys, queries } from './queries'
import { toast } from './toast'
import type { SaveProductsResult } from './types'

/**
 * TENANT-5 + section 17: a catalogue file (the customer's category file or 11_Products), read in the
 * browser and sent 500 valid rows at a time. Decided 09/12/2026: customers' products then get their
 * codes, and old codes of the same products may be hidden with it (never deleted).
 */
export function useProductFile(onDone: () => void, catalogueOnly = false) {
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ProductFilePreview | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [sent, setSent] = useState(0)
  const [hideOld, setHideOld] = useState(true)
  const latest = useRef<File | null>(null)
  const rows = preview?.rows ?? []
  const catalogue = useQuery(queries.platformProducts())
  const known = catalogue.data?.items ?? []
  const replaced = replacedProducts(rows, known)

  const upload = useMutation({
    mutationFn: async () => {
      const total = { inserted: 0, updated: 0, linked: 0 }
      // The list changes as soon as the rows are saved
      const old = hideOld ? replaced : []
      setSent(0)
      for (const group of batches(rows)) {
        const saved = await api.post<SaveProductsResult>('/platform/products', { rows: group, fromFile: true })
        total.inserted += saved.inserted
        total.updated += saved.updated
        total.linked += saved.linked
        setSent((done) => done + group.length)
      }
      for (const product of old) await api.patch(`/platform/products/${encodeURIComponent(product.productCode)}`, { active: false })
      return total
    },
    onSuccess: ({ inserted, updated, linked }) => {
      const skipped = preview?.problems.length ?? 0
      const message = t('toast.productsImported', { file: file?.name ?? '', inserted, updated })
      const links = linked > 0 ? t('toast.productsLinked', { count: linked }) : ''
      if (skipped > 0) toast.warning(message, [t('toast.productsSkipped', { count: skipped }), links].filter(Boolean).join(' '))
      else toast.success(message, links || undefined)
      onDone()
    },
    // Batches already saved stay saved, so the lists must show them either way
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: keys.products }), queryClient.invalidateQueries({ queryKey: keys.clients })]),
  })

  const choose = async (picked: File) => {
    latest.current = picked
    upload.reset()
    setFile(picked)
    setPreview(null)
    setReadError(null)
    const read = await readProductFile(picked, catalogueOnly).catch(() => undefined)
    // Another file may have been picked meanwhile
    if (latest.current !== picked) return
    if (read === undefined) setReadError(t('platformProducts.readFailed'))
    else if (!read) setReadError(t('platformProducts.noSheet'))
    else if (read.missingHeaders.length > 0) setReadError(t('platformProducts.missingHeaders', { sheet: read.sheet, headers: read.missingHeaders.join(', ') }))
    else setPreview(read)
  }

  const failure = upload.isError ? (sent > 0 ? t('platformProducts.partialFailed', { done: sent, total: rows.length, error: errorMessage(upload.error) }) : errorMessage(upload.error)) : undefined
  return { file, preview, rows, known, replaced, hideOld, setHideOld, sent, pending: upload.isPending, error: readError ?? failure, choose, submit: () => upload.mutate(), save: () => upload.mutateAsync() }
}

export type ProductFileState = ReturnType<typeof useProductFile>
