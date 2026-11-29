/**
 * Decided 30/11/2026: the toast as Ant Design draws a notification, in the app's tokens and with no
 * shadow: a card on a light band of the kind's colour, a faint frame of that colour and a 3 px bar
 * of it on the left, the kind's icon in a fixed 20 px column, the text taking the room left (it
 * wraps, never pushes the close button), and the close button fixed in the top-right corner. A
 * stacked toast is clipped to its own box, so a longer one behind the front toast never shows its
 * text below it. Kept apart from the Toaster so the rules are tested (frontend/test/toast-layout.test.ts).
 */
export const TOAST_CLASSES = {
  toast:
    'relative grid w-full grid-cols-[20px_minmax(0,1fr)_24px] items-start overflow-hidden gap-x-3 rounded-md border border-l-[3px] py-3 pr-2 pl-3 text-caption text-ink-body font-sans',
  icon: 'col-start-1 row-start-1 flex size-5 items-center justify-center [&_svg]:size-[18px]',
  content: 'col-start-2 row-start-1 min-w-0 break-words',
  title: 'font-medium leading-5 text-ink',
  description: 'mt-1 leading-5 text-ink-meta',
  closeButton:
    '!static col-start-3 row-start-1 !m-0 flex !size-6 items-center justify-center self-start !translate-none rounded-sm !border-0 !bg-transparent text-ink/45 hover:!bg-chrome hover:text-ink',
  success: 'border-success/25 border-l-success bg-success-band [&_[data-icon]]:text-success',
  info: 'border-primary/25 border-l-primary bg-band-blue [&_[data-icon]]:text-primary',
  warning: 'border-warning/25 border-l-warning bg-warning-band [&_[data-icon]]:text-warning',
  error: 'border-alert/25 border-l-alert bg-alert-band [&_[data-icon]]:text-alert',
} as const
