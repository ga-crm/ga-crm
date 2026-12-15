import { Crown, ShieldCheck, UserRound, UsersRound } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { tDynamic } from '../i18n'
import type { CellTone } from '../lib/cellTones'
import type { Role } from '../lib/types'

/** Decided 16/12/2026 (owner, layout A): a colour of its own per level, the GA director in violet. */
const ROLE_LOOKS: Record<Role, [CellTone, LucideIcon]> = {
  PLATFORM_ADMIN: ['orange', ShieldCheck],
  GAD: ['violet', Crown],
  ADMIN: ['blue', ShieldCheck],
  BM: ['teal', UsersRound],
  UM: ['green', UsersRound],
  FC: ['gray', UserRound],
}

/**
 * A role on a pale band of its colour, with its icon. Decided 16/12/2026 (owner): shown in "Tài khoản
 * của bạn", on the "Vai trò" line, rather than in the header.
 */
export function RoleTag({ role }: { role: Role }) {
  const [tone, Icon] = ROLE_LOOKS[role] ?? (['gray', UserRound] as const)
  return (
    <span
      className={`inline-flex h-6 flex-none items-center gap-1.5 rounded-sm px-1.5 text-caption font-medium whitespace-nowrap cell-tone-${tone}`}
      style={{ color: 'var(--tone-ink)', background: 'var(--tone-band, var(--color-band))' }}
    >
      <Icon aria-hidden size={13} className="flex-none" />
      {tDynamic(`role.${role}`, role)}
    </span>
  )
}
