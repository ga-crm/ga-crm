import { normalizeName } from '../../../common/normalize.js';
import type { LeadOption } from '../shared/lead.entities.js';

/** The lists whose values leads carry as words (OPT-3). */
export type TextKind = 'source' | 'phone_source';

/**
 * The shown values of one list by what a file or a form may call them, without case or marks. The
 * label wins; a renamed value is still found by its code (OPT-3: renaming keeps the code), and one
 * moved into another is read as that one (decided 10/12/2026). A hidden value is left out (OPT-8).
 */
export function shownByLabel(
  items: readonly LeadOption[],
  kind: TextKind,
): Map<string, string> {
  const list = items.filter((item) => item.kind === kind);
  const byCode = new Map(list.map((item) => [item.code, item]));
  const kept = (item: LeadOption) =>
    (item.mergedInto && byCode.get(item.mergedInto)) || item;
  const known = new Map([
    ...list.map((item) => [normalizeName(item.code), kept(item)] as const),
    ...list.map((item) => [item.labelNorm, kept(item)] as const),
  ]);
  return new Map(
    [...known].flatMap(([norm, item]) =>
      item.active ? [[norm, item.code] as const] : [],
    ),
  );
}
