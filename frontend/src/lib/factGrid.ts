/**
 * Decided 29/11/2026: the list (`FACT_GRID`) sizes the label column to its longest label, so labels
 * stay on one line and every value starts at the same place. A row takes two of the list's columns.
 */
export const FACT_GRID = {
  one: 'grid grid-cols-[fit-content(50%)_1fr] gap-x-8 md:grid-cols-[fit-content(18rem)_1fr]',
  two: 'grid grid-cols-[fit-content(50%)_1fr] gap-x-8 lg:grid-cols-[repeat(2,fit-content(18rem)_1fr)]',
  twoWide: 'grid grid-cols-[fit-content(50%)_1fr] gap-x-8 xl:grid-cols-[repeat(2,fit-content(18rem)_1fr)]',
  three: 'grid grid-cols-[fit-content(50%)_1fr] gap-x-8 md:grid-cols-[repeat(2,fit-content(18rem)_1fr)] xl:grid-cols-[repeat(3,fit-content(18rem)_1fr)]',
}
