import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'
import { TOAST_CLASSES } from '@/lib/toastStyles'

/**
 * shadcn/ui Sonner, coloured by the app's tokens instead of next-themes: each kind uses its status
 * band, so every theme and accent keeps it readable.
 */
const Toaster = ({ ...props }: ToasterProps) => (
  <Sonner
    className="toaster group"
    icons={{
      success: <CircleCheckIcon />,
      info: <InfoIcon />,
      warning: <TriangleAlertIcon />,
      error: <OctagonXIcon />,
      loading: <Loader2Icon className="animate-spin" />,
    }}
    toastOptions={{
      unstyled: true,
      classNames: TOAST_CLASSES,
    }}
    {...props}
  />
)

export { Toaster }
