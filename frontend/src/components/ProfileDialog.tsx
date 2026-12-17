import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Camera, Lock, Trash2 } from 'lucide-react'
import { useRef } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { t, tDynamic } from '../i18n'
import { api, errorMessage } from '../lib/api'
import { keys } from '../lib/queries'
import { toast } from '../lib/toast'
import type { Me } from '../lib/types'
import { Button, Dialog, DialogForm, Field, Input } from './ui'
import { UserAvatar } from './UserAvatar'

const schema = z.object({ name: z.string().trim().min(1, t('validation.required')).max(100, t('validation.tooLong')) })
const ACCEPT = 'image/jpeg,image/png,image/webp'

/**
 * Decided 18/12/2026 (owner): a person edits their own profile: their name and their round photo.
 * Email, agent code and role are the GA's to change (ROLE-2, USER-6), so they only show here.
 */
export function ProfileDialog({ me, open, onClose }: { me: Me; open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const picker = useRef<HTMLInputElement>(null)
  const form = useForm<{ name: string }>({ resolver: zodResolver(schema), values: { name: me.user.name }, mode: 'onTouched' })
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.me })

  const save = useMutation({
    mutationFn: (name: string) => api.patch('/me', { name }),
    onSuccess: async () => {
      await refresh()
      toast.success(t('toast.profileSaved'))
      onClose()
    },
  })
  // A photo is saved as soon as it is picked, as on Facebook; the name waits for "Save"
  const photo = useMutation({
    mutationFn: (file: File | null) => (file ? api.upload('/users/me/avatar', [file], 'file', 'PUT') : api.delete('/users/me/avatar')),
    onSuccess: async (_, file) => {
      await refresh()
      toast.success(file ? t('toast.photoChanged') : t('toast.photoRemoved'))
    },
    onError: (error) => toast.error(t('toast.photoFailed'), errorMessage(error)),
  })

  const locked = [
    { label: t('profile.email'), value: me.user.email },
    ...(me.user.agentCode ? [{ label: t('profile.agentCode'), value: me.user.agentCode }] : []),
    { label: t('home.roles'), value: me.roles.map((role) => tDynamic(`role.${role}`, role)).join(', ') },
  ]

  return (
    <Dialog title={t('profile.title')} description={t('profile.description')} open={open} onClose={onClose}>
      <DialogForm
        onSubmit={form.handleSubmit(({ name }) => save.mutate(name))}
        onCancel={onClose}
        submitLabel={t('profile.save')}
        pending={save.isPending}
        error={save.isError ? errorMessage(save.error) : undefined}
      >
        <div className="mb-4 flex items-center gap-4">
          <button
            type="button"
            onClick={() => picker.current?.click()}
            disabled={photo.isPending}
            aria-label={me.user.avatarAt ? t('profile.changePhoto') : t('profile.addPhoto')}
            className="group relative flex-none cursor-pointer rounded-full disabled:cursor-wait"
          >
            <UserAvatar userId={me.user.id} name={me.user.name} avatarAt={me.user.avatarAt} className="size-20 text-section-title" />
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none">
              <Camera aria-hidden size={22} />
            </span>
          </button>
          <div className="min-w-0">
            <p className="text-link font-medium text-ink">{t('profile.photo')}</p>
            <p className="mb-2 text-caption text-ink-meta">{t('profile.photoHint')}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={photo.isPending} onClick={() => picker.current?.click()}>
                <Camera aria-hidden size={16} />
                {me.user.avatarAt ? t('profile.changePhoto') : t('profile.addPhoto')}
              </Button>
              {me.user.avatarAt && (
                <Button variant="ghost" disabled={photo.isPending} onClick={() => photo.mutate(null)}>
                  <Trash2 aria-hidden size={16} />
                  {t('profile.removePhoto')}
                </Button>
              )}
            </div>
          </div>
          <input
            ref={picker}
            type="file"
            accept={ACCEPT}
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) photo.mutate(file)
            }}
          />
        </div>
        <Field label={t('profile.name')} htmlFor="profile-name" required error={form.formState.errors.name?.message}>
          <Input id="profile-name" autoComplete="name" placeholder={t('placeholder.fullName')} aria-invalid={!!form.formState.errors.name} {...form.register('name')} />
        </Field>
        {/* Shown, not editable: the GA changes these */}
        <dl className="divide-y divide-band rounded-md border border-band bg-chrome/50 px-4 text-caption">
          {locked.map((fact) => (
            <div key={fact.label} className="flex justify-between gap-4 py-2.5">
              <dt className="flex-none text-ink-meta">{fact.label}</dt>
              <dd className="min-w-0 truncate text-right text-ink-body">{fact.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-1.5 flex items-center gap-1.5 text-caption text-ink-meta">
          <Lock aria-hidden size={12} />
          {t('profile.lockedHint')}
        </p>
      </DialogForm>
    </Dialog>
  )
}
