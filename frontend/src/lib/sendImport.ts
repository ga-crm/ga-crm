import { api } from './api'
import { pickCells } from './spreadsheet'
import type { ParsedSheet } from './spreadsheet'
import type { ImportPlan, ImportScope } from './types'

const CHUNK_SIZE = 500 // Section 17.10
const MAX_SHEETS = 30 // CreateImportDto

export interface SendImport {
  fileName: string
  scope: ImportScope
  /** Decided 03/12/2026: a contract list is one agent's file; the API checks its splits as such. */
  agentFile?: string
  sheets: readonly ParsedSheet[]
  /** Called once the API has planned the import, before any row is sent. */
  onPlanned?: (plan: ImportPlan) => Promise<void>
  onProgress: (done: number, total: number) => void
}

/**
 * IMP-3: plan, send in chunks, check; returns the import's id. Nothing is written until the import's
 * own screen confirms it. Half-sent rows must not wait around as an open import, so a failure cancels it.
 */
export async function sendImport({ fileName, scope, agentFile, sheets, onPlanned, onProgress }: SendImport): Promise<string> {
  let importId: string | null = null
  try {
    const sent = sheets.slice(0, MAX_SHEETS)
    const plan = await api.post<ImportPlan>('/imports', { fileName, kind: 'SUCCESS', scope, agentFile, sheets: sent.map(({ name, headers }) => ({ name, headers })) })
    importId = plan.id
    await onPlanned?.(plan)
    const work = plan.sheets
      .filter((sheet) => sheet.status === 'READY')
      .flatMap((sheet) => {
        const source = sent.find((candidate) => candidate.name.trim().toLowerCase() === sheet.name.toLowerCase())
        // A row with data only in columns outside the template has nothing to send
        const rows = (source?.rows ?? []).map((row) => ({ r: row.r, c: pickCells(row, sheet.present) })).filter((row) => row.c.some((cell) => cell !== null))
        const chunks = []
        for (let start = 0; start < rows.length; start += CHUNK_SIZE) chunks.push({ sheet: sheet.name, rows: rows.slice(start, start + CHUNK_SIZE) })
        return chunks
      })
    const total = work.reduce((sum, chunk) => sum + chunk.rows.length, 0)
    let done = 0
    onProgress(done, total)
    for (const chunk of work) {
      await api.post(`/imports/${plan.id}/rows`, chunk)
      done += chunk.rows.length
      onProgress(done, total)
    }
    await api.post(`/imports/${plan.id}/validate`)
    return plan.id
  } catch (failure) {
    if (importId) await api.post(`/imports/${importId}/cancel`).catch(() => undefined)
    throw failure
  }
}
