import { useSyncExternalStore } from 'react'

const subscribe = (listener: () => void) => {
  window.addEventListener('resize', listener)
  return () => {
    window.removeEventListener('resize', listener)
  }
}

/** The window's width, kept current as it is resized. */
export const useWindowWidth = () => useSyncExternalStore(subscribe, () => window.innerWidth)

/** Below this width a conversation takes the whole screen, as Facebook does on phones. */
export const PHONE_WIDTH = 640
