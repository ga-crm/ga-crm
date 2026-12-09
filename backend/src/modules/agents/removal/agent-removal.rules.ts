/** The calendar day in Vietnam (DATA-2), for the end date of a removed agent. */
export const vietnamDay = (at: Date): string =>
  new Date(at.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

/** Sums what each step moved, by kind, for the audit and the answer. */
export function addCounts(
  into: Record<string, number>,
  more: Record<string, number>,
): Record<string, number> {
  for (const [kind, count] of Object.entries(more))
    into[kind] = (into[kind] ?? 0) + count;
  return into;
}
