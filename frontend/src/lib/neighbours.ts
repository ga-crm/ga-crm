/** The records before and after `id` in the order the screen shows them, and its place in it (from 1). */
export function neighbours(ids: readonly string[], id: string): { previous: string | null; next: string | null; position: number } {
  const index = ids.indexOf(id)
  if (index < 0) return { previous: null, next: null, position: 0 }
  return { previous: ids[index - 1] ?? null, next: ids[index + 1] ?? null, position: index + 1 }
}
