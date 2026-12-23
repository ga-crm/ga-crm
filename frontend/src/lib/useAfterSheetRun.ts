import { useQueryClient } from '@tanstack/react-query'
import type { SheetKind, SheetState } from './googleSheet'
import { keys, queries } from './queries'

/** What a finished run changed: the leads or clients, the import history and the link itself. */
export function useAfterSheetRun(kind: SheetKind) {
  const queryClient = useQueryClient()
  return async (state: SheetState) => {
    queryClient.setQueryData(queries.googleSheet(kind).queryKey, state)
    await Promise.all([keys.imports, kind === 'LEADS' ? keys.leads : keys.clients].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
  }
}
