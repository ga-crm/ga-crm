/** Formats of the fields a lead form and the lead list's filters accept. */
export { PRODUCT_KEY } from '../../products/products.api.js';

/** Codes of the National Statistics Office list (decided 26/11/2026). */
export const PROVINCE_CODE = /^\d{2}$/;
export const WARD_CODE = /^\d{5}$/;

/**
 * An interest or care result code: the built-in ones and those `codeFromLabel` makes, or NONE.
 * CLAUDE.md rule 11: a hand-edited filter value of another shape is refused, not searched.
 */
export const OPTION_CODE = /^[A-Z0-9_]{1,60}$/;
