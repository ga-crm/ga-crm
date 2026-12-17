import { useState } from 'react'
import { avatarUrl } from '../lib/api'
import { initials } from '../lib/initials'
import { cn } from '../lib/utils'

/**
 * Decided 18/12/2026 (owner): a person's round photo, or their initials on the accent colour while
 * they have none (or it fails to load).
 */
export function UserAvatar({ userId, name, avatarAt, className }: { userId: string; name: string; avatarAt?: string | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  const photo = avatarAt && failed !== avatarAt ? avatarUrl(userId, avatarAt) : null
  return (
    <span aria-hidden className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary font-medium text-on-primary', className)}>
      {photo ? <img src={photo} alt="" className="size-full object-cover" onError={() => setFailed(avatarAt ?? null)} /> : initials(name)}
    </span>
  )
}
