import { UsersRound } from 'lucide-react'
import { cn } from '../../lib/utils'
import { UserAvatar } from '../UserAvatar'

/**
 * Decided 18/12/2026 (owner): who a conversation or message is with, round as on Facebook: the
 * person's photo, their initials while they have none, or the group mark.
 */
export function ChatFace({ person, group, className }: { person?: { id: string; name: string; avatarAt?: string | null } | null; group?: boolean; className?: string }) {
  if (group || !person)
    return (
      <span aria-hidden className={cn('flex shrink-0 items-center justify-center rounded-full bg-chrome text-ink-list', className)}>
        <UsersRound className="size-1/2" />
      </span>
    )
  return <UserAvatar userId={person.id} name={person.name} avatarAt={person.avatarAt} className={cn('bg-band-blue text-primary-deep', className)} />
}
