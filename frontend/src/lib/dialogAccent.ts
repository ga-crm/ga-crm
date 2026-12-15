import type { LucideIcon } from 'lucide-react'
import { createContext } from 'react'

/**
 * Decided 16/12/2026 (owner, form and dialog layout B): the screen a dialog opens on, so its header
 * takes that screen's menu group hue and icon, as the sidebar shows them. AppShell provides it; a
 * dialog outside the shell (sign-in) stays neutral.
 */
export interface DialogAccent {
  /** A CSS colour, `var(--color-group-*)`. */
  hue: string
  icon: LucideIcon
}
export const DialogAccentContext = createContext<DialogAccent | null>(null)
