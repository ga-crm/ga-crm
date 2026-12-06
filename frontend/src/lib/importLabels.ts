import { tDynamic } from '../i18n'

/**
 * Decided 06/12/2026 (owner): people never see the insurer's sheet codes (02_Clients, 03_Policies...),
 * which are how the import works inside; a known sheet shows what it holds ("Hợp đồng"). A sheet of
 * the person's own file that is not one of them keeps the name it has in their file.
 */
export const sheetLabel = (name: string): string => tDynamic(`imports.sheetName.${name.trim().toLowerCase()}`, name)
