import { describe, expect, it } from 'vitest'
import { TOAST_CLASSES } from '../src/lib/toastStyles'

const classes = (value: string) => value.split(/\s+/)

/**
 * Decided 30/11/2026: the toast's layout contract. The icon and the close button keep fixed places
 * whatever the text length; the text takes the room left and wraps, even a word with no spaces.
 */
describe('toast layout', () => {
  it('lays the toast out on three columns: a 20 px icon, the text, a 24 px close button', () => {
    expect(classes(TOAST_CLASSES.toast)).toEqual(expect.arrayContaining(['grid', 'grid-cols-[20px_minmax(0,1fr)_24px]', 'items-start']))
  })

  it('clips a toast to its box, so a taller one stacked behind never shows its text below the front one', () => {
    expect(classes(TOAST_CLASSES.toast)).toContain('overflow-hidden')
  })

  it('pins the icon to the first column and the top', () => {
    expect(classes(TOAST_CLASSES.icon)).toEqual(expect.arrayContaining(['col-start-1', 'row-start-1', 'size-5']))
  })

  it('lets the text shrink and wrap instead of pushing the close button', () => {
    expect(classes(TOAST_CLASSES.content)).toEqual(expect.arrayContaining(['col-start-2', 'min-w-0', 'break-words']))
  })

  it('keeps the close button in the last column, top-right, at one size', () => {
    expect(classes(TOAST_CLASSES.closeButton)).toEqual(expect.arrayContaining(['!static', 'col-start-3', 'row-start-1', 'self-start', '!size-6', '!translate-none']))
  })

  it('marks each kind with its colour: the left bar and icon, and a light band of it behind', () => {
    for (const [kind, colour, band] of [['success', 'success', 'bg-success-band'], ['info', 'primary', 'bg-band-blue'], ['warning', 'warning', 'bg-warning-band'], ['error', 'alert', 'bg-alert-band']] as const) {
      expect(classes(TOAST_CLASSES[kind])).toEqual(expect.arrayContaining([`border-l-${colour}`, `border-${colour}/25`, band, `[&_[data-icon]]:text-${colour}`]))
    }
  })

  it('follows the design rules: theme tokens only, no shadow', () => {
    const all = Object.values(TOAST_CLASSES).join(' ')
    expect(all).not.toMatch(/shadow/)
    expect(all).not.toMatch(/#[0-9a-f]{3,6}/i)
    expect(classes(TOAST_CLASSES.toast)).toEqual(expect.arrayContaining(['border', 'border-l-[3px]']))
  })
})
