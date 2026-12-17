import { useMutation } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, LogOut, MessageSquareHeart, Pencil, Settings } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { t, tDynamic } from '../i18n'
import { api, ApiError, errorMessage } from '../lib/api'
import { setSessionUser } from '../lib/queryClient'
import { toast } from '../lib/toast'
import type { Me } from '../lib/types'
import { FeedbackDialog } from './FeedbackDialog'
import { RoleTag } from './RoleTag'
import { SidePanel } from './SidePanel'
import { useUrlState } from '../lib/useUrlState'
import { ProfileDialog } from './ProfileDialog'
import { UserAvatar } from './UserAvatar'


/**
 * The avatar in the global bar opens a panel on the right (shadcn/ui Drawer): who is signed in,
 * where, a way to Settings, and sign-out.
 */
export function AccountMenu({ me }: { me: Me }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  // Decided 17/12/2026 (owner): feedback on the platform, from anyone in a GA to its director
  const [feedback, setFeedback] = useState<string | null>(null)
  // Decided 18/12/2026 (owner): the profile opens from the panel's head, kept in the URL
  const url = useUrlState()
  const editing = url.get('profile') === '1' && !!me.tenant

  const signedOut = () => {
    setSessionUser(null)
    toast.info(t('toast.signedOut'))
    navigate('/login', { replace: true })
  }
  // Only a sign-out the API confirmed (or a session it no longer knows, 401) leaves the account.
  // Anything else keeps the cookie alive, so saying "signed out" would leave the next person on a
  // shared computer inside this account.
  const signOut = useMutation({
    mutationFn: () => api.post('/auth/sign-out'),
    onSuccess: signedOut,
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) signedOut()
      else toast.error(t('toast.signOutFailed'), errorMessage(error))
    },
  })

  const avatar = (size: 'sm' | 'lg') => (
    <UserAvatar userId={me.user.id} name={me.user.name} avatarAt={me.user.avatarAt} className={size === 'lg' ? 'size-12 text-link' : 'size-8 text-caption'} />
  )
  const roleNames = me.roles.map((role) => tDynamic(`role.${role}`, role)).join(', ')
  const facts: { label: string; value: string; show?: ReactNode }[] = [
    { label: t('invite.ga'), value: me.tenant?.name ?? t('home.platform') },
    // Decided 16/12/2026 (owner): each role as a tag in its colour
    {
      label: t('home.roles'),
      value: roleNames,
      show: (
        <span className="flex flex-wrap justify-end gap-1">
          {me.roles.map((role) => (
            <RoleTag key={role} role={role} />
          ))}
        </span>
      ),
    },
    ...(me.user.agentCode ? [{ label: t('home.agentCode'), value: me.user.agentCode }] : []),
    { label: t('home.reach'), value: tDynamic(`reach.${me.reach}`, me.reach) },
  ]

  return (
    <>
    <SidePanel
      open={open}
      onOpenChange={setOpen}
      title={t('account.menu')}
      trigger={
        <button
          type="button"
          aria-label={t('account.menu')}
          className="group flex min-h-11 cursor-pointer items-center gap-2 rounded-md text-nav text-ink-nav hover:text-ink"
        >
          {avatar('sm')}
          <span className="hidden max-w-48 truncate 2xl:inline">{me.user.name}</span>
          <ChevronDown aria-hidden size={16} className="shrink-0 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
        </button>
      }
      footer={
        <button
          type="button"
          disabled={signOut.isPending}
          onClick={() => signOut.mutate()}
          className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-3 text-nav text-ink-nav hover:bg-band hover:text-ink disabled:cursor-default disabled:opacity-60"
        >
          <LogOut aria-hidden size={18} className="shrink-0" />
          {t('nav.signOut')}
        </button>
      }
    >
      {me.tenant ? (
        // The whole head opens the profile; hovering the photo shows the pen
        <button
          type="button"
          onClick={() => {
            setOpen(false)
            url.set({ profile: '1' }, { push: true })
          }}
          aria-label={t('profile.edit')}
          className="group mx-2 mt-2 mb-2 flex w-[calc(100%-1rem)] cursor-pointer items-center gap-4 rounded-md px-3 py-3 text-left hover:bg-chrome"
        >
          <span className="relative flex-none">
            {avatar('lg')}
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none">
              <Pencil aria-hidden size={18} />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-subhead text-ink">{me.user.name}</span>
            <span className="mt-1 block truncate text-caption text-ink-meta">{me.user.email}</span>
          </span>
          <Pencil aria-hidden size={16} className="flex-none text-ink-meta opacity-0 transition-opacity duration-200 group-hover:opacity-100 motion-reduce:transition-none" />
        </button>
      ) : (
        <div className="flex items-center gap-4 px-5 pt-5 pb-4">
          {avatar('lg')}
          <div className="min-w-0">
            <p className="truncate text-subhead text-ink">{me.user.name}</p>
            <p className="mt-1 truncate text-caption text-ink-meta">{me.user.email}</p>
          </div>
        </div>
      )}
      <dl className="mx-5 divide-y divide-band rounded-md border border-band px-4 text-caption">
        {facts.map((fact) => (
          <div key={fact.label} className="flex justify-between gap-4 py-3">
            <dt className="flex-none text-ink-meta">{fact.label}</dt>
            <dd className="min-w-0 truncate text-right text-ink-body" title={fact.value}>
              {fact.show ?? fact.value}
            </dd>
          </div>
        ))}
      </dl>
      <Link
        to="/settings"
        onClick={() => setOpen(false)}
        className="mx-2 mt-3 mb-2 flex min-h-11 items-center gap-3 rounded-md px-3 text-nav text-ink-nav hover:bg-chrome hover:text-ink"
      >
        <Settings aria-hidden size={18} className="shrink-0" />
        <span className="flex-1">{t('nav.settings')}</span>
        <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-meta" />
      </Link>
      {me.tenant && (
        <button
          type="button"
          onClick={() => {
            setOpen(false)
            setFeedback(location.pathname)
          }}
          className="mx-2 mb-2 flex min-h-11 w-[calc(100%-1rem)] cursor-pointer items-center gap-3 rounded-md px-3 text-left text-nav text-ink-nav hover:bg-chrome hover:text-ink"
        >
          <MessageSquareHeart aria-hidden size={18} className="shrink-0" />
          <span className="flex-1">
            {t('feedback.open')}
            <span className="block text-caption text-ink-meta">{t('feedback.openHint')}</span>
          </span>
          <ChevronRight aria-hidden size={16} className="shrink-0 text-ink-meta" />
        </button>
      )}
    </SidePanel>
    {me.tenant && <FeedbackDialog open={feedback !== null} page={feedback ?? ''} onClose={() => setFeedback(null)} />}
    {me.tenant && <ProfileDialog me={me} open={editing} onClose={() => url.set({ profile: null })} />}
    </>
  )
}
