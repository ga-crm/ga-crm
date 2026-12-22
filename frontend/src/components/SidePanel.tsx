import { X } from 'lucide-react'
import { Dialog as BesidePanel } from 'radix-ui'
import type { CSSProperties, ReactNode } from 'react'
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/components/shadcn/drawer'
import { t } from '../i18n'
import { IconButton } from './ui'

/** Focus the panel itself, not its first button, so Enter cannot press "mark all read" by accident. */
function focusPanel(event: Event) {
  event.preventDefault()
  ;(event.currentTarget as HTMLElement | null)?.focus()
}

/**
 * A panel that slides in from the right and floats beside the page, like the macOS Notification
 * Centre (shadcn/ui Drawer on vaul). Used by the account menu and the notification bell.
 */
export function SidePanel({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  action,
  footer,
  beside = false,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The button that opens it; it gets the open state and keyboard handling. Left out when the page opens it. */
  trigger?: ReactNode
  title: ReactNode
  description?: ReactNode
  /** Beside the title, before the close button (for example "mark all read"). */
  action?: ReactNode
  footer?: ReactNode
  /** The page behind stays in use: no dimming, and a click outside does not close the panel. */
  beside?: boolean
  children: ReactNode
}) {
  // The two libraries keep their own context, so the title and the close button come from the one that holds the panel
  const Title = beside ? BesidePanel.Title : DrawerTitle
  const Description = beside ? BesidePanel.Description : DrawerDescription
  const Close = beside ? BesidePanel.Close : DrawerClose
  const content = (
    <>
      {/* Header and footer are chrome bands; the body is the canvas. Text sits 20 px from the edge */}
      <DrawerHeader className="flex-none flex-row items-center gap-2 bg-chrome py-3 pr-3 pl-5 md:gap-2">
        <div className="min-w-0 flex-1">
          <Title className="truncate text-link font-medium text-ink">{title}</Title>
          {description && <Description className="truncate text-caption text-ink-meta">{description}</Description>}
        </div>
        {action}
        <Close asChild>
          <IconButton label={t('common.close')} tone="neutral" className="flex-none">
            <X aria-hidden size={18} />
          </IconButton>
        </Close>
      </DrawerHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      {footer && <DrawerFooter className="flex-none gap-0 border-t border-band bg-chrome p-2">{footer}</DrawerFooter>}
    </>
  )

  // vaul locks the page behind whenever the page opens it itself, so this one is a plain non-modal Radix dialog
  if (beside)
    return (
      <BesidePanel.Root open={open} onOpenChange={onOpenChange} modal={false}>
        <BesidePanel.Portal>
          <BesidePanel.Content
            {...(!description && { 'aria-describedby': undefined })}
            onOpenAutoFocus={focusPanel}
            onInteractOutside={(event) => event.preventDefault()}
            className="fixed inset-y-2 right-2 z-50 flex w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-lg border border-band bg-canvas text-ink-body outline-none duration-200 ease-out data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:animate-in data-[state=open]:slide-in-from-right motion-reduce:animate-none sm:w-[400px]"
          >
            {content}
          </BesidePanel.Content>
        </BesidePanel.Portal>
      </BesidePanel.Root>
    )

  return (
    <Drawer direction="right" open={open} onOpenChange={onOpenChange} autoFocus>
      {trigger && <DrawerTrigger asChild>{trigger}</DrawerTrigger>}
      <DrawerContent
        overlayClassName="bg-black/40"
        // Inset 8 px from the edges; slides fully off screen, gap included
        style={{ '--initial-transform': 'calc(100% + 8px)' } as CSSProperties}
        onOpenAutoFocus={focusPanel}
        className="w-[calc(100vw-1rem)] overflow-hidden rounded-lg border border-band bg-canvas text-ink-body outline-none data-[vaul-drawer-direction=right]:inset-y-2 data-[vaul-drawer-direction=right]:right-2 data-[vaul-drawer-direction=right]:w-[calc(100vw-1rem)] data-[vaul-drawer-direction=right]:border data-[vaul-drawer-direction=right]:border-band data-[vaul-drawer-direction=right]:sm:w-[400px] data-[vaul-drawer-direction=right]:sm:max-w-[400px]"
      >
        {content}
      </DrawerContent>
    </Drawer>
  )
}
