/**
 * Decided 18/12/2026 (owner): "Sổ tay của tôi". A note holds up to 2000 characters; one person keeps
 * at most 500, and the notebook lists the 200 changed last.
 */
export const NOTEBOOK_RULES = {
  bodyMax: 2000,
  perPerson: 500,
  listed: 200,
} as const;

/** Whether one more note fits in a notebook that holds `count`. */
export const notebookFull = (count: number): boolean =>
  count >= NOTEBOOK_RULES.perPerson;
