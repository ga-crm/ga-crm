/**
 * Decided 10/12/2026 (owner): scrollbars stay out of sight until their box scrolls. While it scrolls,
 * and a moment after, the box carries `data-scrolling`, which shows its bar (index.css).
 */
const SHOWN_AFTER_MS = 900

export function showScrollbarsWhileScrolling(): void {
  const timers = new WeakMap<Element, number>()
  document.addEventListener(
    'scroll',
    (event) => {
      const box = event.target === document ? document.documentElement : event.target
      if (!(box instanceof Element)) return
      box.setAttribute('data-scrolling', '')
      window.clearTimeout(timers.get(box))
      timers.set(
        box,
        window.setTimeout(() => box.removeAttribute('data-scrolling'), SHOWN_AFTER_MS),
      )
    },
    { capture: true, passive: true },
  )
}
