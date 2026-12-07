import { tDynamic } from '../i18n'
import type { ImportSummary } from './types'

/**
 * Decided 06/12/2026 (owner): people never see the insurer's sheet codes (02_Clients, 03_Policies...),
 * which are how the import works inside; a known sheet shows what it holds ("Hợp đồng"). A sheet of
 * the person's own file that is not one of them keeps the name it has in their file.
 */
export const sheetLabel = (name: string): string => tDynamic(`imports.sheetName.${name.trim().toLowerCase()}`, name)

/**
 * Decided 30/11/2026: what an import took in; a Success import made before scopes took several kinds.
 * Decided 07/12/2026: one with only the products of policies is the product file.
 */
export function importKind(item: Pick<ImportSummary, 'kind' | 'scope' | 'sheets'>) {
  if (item.kind === 'LEADS') return 'LEADS'
  const products = item.sheets.length > 0 && item.sheets.every((sheet) => sheet.name.toLowerCase() === '04_policy_products')
  return products ? 'PRODUCTS' : (item.scope ?? 'SUCCESS')
}
