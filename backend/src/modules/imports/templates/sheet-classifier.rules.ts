import { TEMPLATES_BY_KIND } from './import-sheets.data.js';
import type { SheetTemplate } from './sheet-template.types.js';

/** Reference sheets of the DLVN template carry no records. */
const REFERENCE_SHEET = /^(00_|11_|12_)/i;
/** IMP-3 + IMP-33: 06 and 08-10 come later; 13 is the lead file, imported on its own. */
const LATER_SHEET = /^(06|0[89]|10|13)_/i;

export function classifySheet(
  name: string,
): SheetTemplate | 'LATER' | 'IGNORED' {
  const normalized = name.trim().toLowerCase();
  const template = TEMPLATES_BY_KIND.SUCCESS.find(
    (sheet) => sheet.name.toLowerCase() === normalized,
  );
  if (template) return template;
  if (REFERENCE_SHEET.test(normalized)) return 'IGNORED';
  return LATER_SHEET.test(normalized) ? 'LATER' : 'IGNORED';
}
