import { normalizeName } from '../../../common/normalize.js';
import type { RequestType } from '../shared/product-code-request.entities.js';
import type { Product } from '../shared/product.entities.js';

/**
 * Decided 09/12/2026: a product code as an imported file names it. The import gives these after
 * planning; `policies` is how many of the file's policies use the code.
 */
export interface ProductCodeSeen {
  productCode: string;
  productName?: string;
  productType?: string;
  productRole: string;
  baseCode?: string;
  policies: number;
}

/** A row of the queue the import writes or refreshes. */
export interface RequestDraft {
  code: string;
  type: RequestType;
  name: string | null;
  kind: string | null;
  role: string | null;
  base: string | null;
  count: number;
}

/**
 * Decided 09/12/2026: the insurer's kinds ("BẢO HIỂM CHÍNH", "SONG HÀNH BẢO VỆ", "BẢO HIỂM BỔ
 * SUNG") and the CRM's two roles. Only the main kind is "Chính"; "SONG HÀNH BẢO VỆ" counts as
 * "Bổ trợ" until the owner says otherwise, and the kind itself is kept beside the role.
 */
export function roleOfType(
  kind: string | undefined,
): 'Chính' | 'Bổ trợ' | undefined {
  if (!kind?.trim()) return undefined;
  return normalizeName(kind) === 'BAO HIEM CHINH' ? 'Chính' : 'Bổ trợ';
}

const differs = (
  fromFile: string | undefined,
  stored: string | null | undefined,
): boolean =>
  !!fromFile?.trim() &&
  !!stored?.trim() &&
  normalizeName(fromFile) !== normalizeName(stored);

/**
 * Decided 09/12/2026: what the GA must look at. A code the catalogue lacks is NEW. A code it has is
 * DIFFERENT when the file gives it another name, kind or role; the catalogue is never changed by
 * the file. Codes that match need nothing.
 */
export function requestsFor(
  seen: readonly ProductCodeSeen[],
  catalogue: ReadonlyMap<string, Product>,
): RequestDraft[] {
  const drafts: RequestDraft[] = [];
  for (const item of seen) {
    const stored = catalogue.get(item.productCode);
    const draft = {
      code: item.productCode,
      name: item.productName?.trim() || null,
      kind: item.productType?.trim() || null,
      role: item.productRole,
      base: item.baseCode?.trim() || null,
      count: item.policies,
    };
    if (!stored) {
      drafts.push({ ...draft, type: 'NEW' });
      continue;
    }
    if (
      differs(item.productName, stored.productName) ||
      differs(item.productType, stored.productType) ||
      differs(item.productRole, stored.productRole)
    )
      drafts.push({ ...draft, type: 'DIFFERENT' });
  }
  return drafts;
}
