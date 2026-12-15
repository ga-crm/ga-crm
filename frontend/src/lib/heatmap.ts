/** Days from `from` to `to`, both included, `YYYY-MM-DD`. */
export function daysBetween(from: string, to: string): string[] {
  const days: string[] = []
  const date = new Date(`${from}T00:00:00Z`)
  const end = new Date(`${to}T00:00:00Z`)
  // A report period is at most 400 days (RPT-4); the cap keeps a bad input from looping long
  while (date <= end && days.length < 400) {
    days.push(date.toISOString().slice(0, 10))
    date.setUTCDate(date.getUTCDate() + 1)
  }
  return days
}

/** Four steps of one hue (sequential): 0 is an empty cell, then 1..4 by the share of the busiest cell. */
export const heatLevel = (value: number, max: number): number => (value <= 0 || max <= 0 ? 0 : Math.min(4, Math.ceil((value / max) * 4)))
