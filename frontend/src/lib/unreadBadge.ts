import { useEffect } from 'react'

/** "(3) GA CRM": the count first, as Facebook does, so it shows on a narrow tab. */
export const titleWithCount = (title: string, count: number): string => {
  const base = title.replace(/^\(\d+\+?\) /, '')
  return count > 0 ? `(${count > 99 ? '99+' : count}) ${base}` : base
}

const ICON_SIZE = 64

/** The tab's icon with a small red count on its top right corner; the plain icon when there is none. */
export async function iconWithCount(source: string, count: number): Promise<string> {
  const image = new Image()
  image.src = source
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = ICON_SIZE
  canvas.height = ICON_SIZE
  const context = canvas.getContext('2d')
  if (!context) return source
  context.drawImage(image, 0, 0, ICON_SIZE, ICON_SIZE)
  const text = count > 9 ? '9+' : String(count)
  // Small, on the corner, so the icon stays readable
  const radius = 15
  context.fillStyle = '#e02424'
  context.beginPath()
  context.arc(ICON_SIZE - radius, radius, radius, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = '#ffffff'
  context.font = `bold ${text.length > 1 ? 17 : 22}px system-ui, sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, ICON_SIZE - radius, radius + 1)
  return canvas.toDataURL('image/png')
}

/**
 * Decided 18/12/2026 (owner): unread chat messages show outside the page too: in the tab's title, as
 * a small red count on the tab's icon, and on the app's icon where the browser supports it (an
 * installed app on Chrome, Edge, Safari). Every change of the count updates all three.
 */
export function useUnreadBadge(count: number): void {
  useEffect(() => {
    document.title = titleWithCount(document.title, count)
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (link) {
      link.dataset.plain ??= link.href
      const plain = link.dataset.plain
      if (count === 0) link.href = plain
      else
        void iconWithCount(plain, count)
          .then((badged) => {
            link.href = badged
          })
          .catch(() => {
            link.href = plain
          })
    }
    if ('setAppBadge' in navigator) {
      void (count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => undefined)
    }
  }, [count])

  // Signing out leaves no count behind
  useEffect(
    () => () => {
      document.title = titleWithCount(document.title, 0)
      const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
      if (link?.dataset.plain) link.href = link.dataset.plain
      if ('clearAppBadge' in navigator) void navigator.clearAppBadge().catch(() => undefined)
    },
    [],
  )

  // A page that sets its own title keeps the count in front of it
  useEffect(() => {
    const element = document.querySelector('title')
    if (!element) return
    const observer = new MutationObserver(() => {
      const next = titleWithCount(document.title, count)
      if (next !== document.title) document.title = next
    })
    observer.observe(element, { childList: true })
    return () => {
      observer.disconnect()
    }
  }, [count])
}
