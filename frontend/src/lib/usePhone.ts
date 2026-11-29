import { useSyncExternalStore } from 'react'

const PHONE = '(max-width: 767px)'

/** Below 768 px, where the page scrolls instead of the table and fixed columns must stay narrow. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = matchMedia(PHONE)
      query.addEventListener('change', onChange)
      return () => {
        query.removeEventListener('change', onChange)
      }
    },
    () => matchMedia(PHONE).matches,
  )
}
