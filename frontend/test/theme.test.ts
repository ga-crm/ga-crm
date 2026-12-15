import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ACCENT_PRESETS, contrast, deriveAccent } from '../src/lib/theme'

const css = readFileSync(resolve(import.meta.dirname, '../src/index.css'), 'utf8')

function tokens(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((match) => [match[1], match[2]]))
}

const base = tokens(css.match(/@theme static \{([\s\S]*?)\n\}/)![1])
const themes: Record<string, Record<string, string>> = { light: base }
for (const match of css.matchAll(/\[data-theme='(\w+)'\] \{([\s\S]*?)\}/g)) {
  themes[match[1]] = { ...base, ...tokens(match[2]) }
}

// Awkward on purpose: colours close to the background of some theme
const CUSTOM_ACCENTS = ['#ffffff', '#000000', '#ffff00', '#ff0000', '#808080', '#14181d']

describe('themes', () => {
  it('defines every theme offered in settings', () => {
    expect(Object.keys(themes).sort()).toEqual(['contrast', 'dark', 'light', 'midnight', 'soft'])
  })

  describe.each(Object.entries(themes))('%s', (_name, theme) => {
    it('keeps all text tiers readable on the canvas and the chrome band (WCAG AA)', () => {
      for (const ink of ['ink', 'ink-lead', 'ink-body', 'ink-list', 'ink-meta', 'ink-nav']) {
        expect(contrast(theme[ink], theme.canvas), `${ink} on canvas`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(theme[ink], theme.chrome), `${ink} on chrome`).toBeGreaterThanOrEqual(4.5)
      }
    })

    it('keeps status badges readable', () => {
      for (const tone of ['success', 'warning', 'notable', 'alert']) {
        expect(contrast(theme[tone], theme[`${tone}-band`]), `${tone} badge`).toBeGreaterThanOrEqual(4.5)
      }
    })

    it('keeps each client tier badge readable (decided 26/11/2026)', () => {
      for (const tier of ['member', 'silver', 'gold', 'diamond']) {
        expect(contrast(theme[`tier-${tier}`], theme[`tier-${tier}-band`]), `${tier} badge`).toBeGreaterThanOrEqual(4.5)
      }
    })

    it('keeps its own accent readable', () => {
      for (const surface of [theme.canvas, theme.chrome]) {
        expect(contrast(theme.primary, surface)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(theme['primary-deep'], surface)).toBeGreaterThanOrEqual(4.5)
      }
      expect(contrast(theme['primary-deep'], theme['band-blue'])).toBeGreaterThanOrEqual(4.5)
      expect(contrast(theme['on-primary'], theme.primary)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(theme['on-primary'], theme['primary-deep'])).toBeGreaterThanOrEqual(4.5)
      expect(contrast(theme['on-hero'], theme.hero)).toBeGreaterThanOrEqual(4.5)
    })

    // Decided 16/12/2026 (owner, table layout B): filled status cells, also inside a row tinted as late
    it('keeps every status cell readable on its fill', () => {
      for (const tone of ['blue', 'teal', 'green', 'orange', 'red', 'amber', 'violet'])
        expect(contrast(theme[`cell-${tone}`], theme[`cell-${tone}-band`]), `${tone} cell`).toBeGreaterThanOrEqual(4.5)
      // `ok` and due times: the tone's text on a white cell
      for (const tone of ['green', 'red', 'blue', 'amber']) expect(contrast(theme[`cell-${tone}`], theme.canvas), `${tone} text`).toBeGreaterThanOrEqual(4.5)
    })

    // Decided 16/12/2026 (owner, layout B): the navy sidebar
    it('keeps the sidebar readable: rows, group names, group hues and counts', () => {
      for (const surface of ['rail', 'rail-hover', 'rail-active']) {
        expect(contrast(theme['rail-ink'], theme[surface]), `rail-ink on ${surface}`).toBeGreaterThanOrEqual(4.5)
        for (const group of ['main', 'work', 'sales', 'comms', 'team', 'data', 'oversight', 'setup', 'platform'])
          expect(contrast(theme[`group-${group}`], theme[surface]), `${group} on ${surface}`).toBeGreaterThanOrEqual(3)
      }
      expect(contrast(theme['rail-meta'], theme.rail), 'rail-meta').toBeGreaterThanOrEqual(4.5)
      expect(contrast('#ffffff', theme['rail-count-alert'])).toBeGreaterThanOrEqual(4.5)
      expect(contrast('#ffffff', theme['rail-count-info'])).toBeGreaterThanOrEqual(4.5)
      expect(contrast(theme['rail-count-warning-ink'], theme['rail-count-warning'])).toBeGreaterThanOrEqual(4.5)
    })

    // Decided 16/12/2026 (owner, form and dialog layout B): a dialog's head tinted with its group's hue
    it('keeps a dialog head readable on every group tint', () => {
      const mix = (a: string, b: string, share: number) =>
        '#' + [1, 3, 5].map((at) => Math.round(parseInt(a.slice(at, at + 2), 16) * share + parseInt(b.slice(at, at + 2), 16) * (1 - share)).toString(16).padStart(2, '0')).join('')
      for (const group of ['main', 'work', 'sales', 'comms', 'team', 'data', 'oversight', 'setup', 'platform']) {
        const band = mix(theme[`group-${group}`], theme.canvas, 0.16)
        expect(contrast(theme.ink, band), `title on ${group}`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(theme['ink-meta'], band), `description on ${group}`).toBeGreaterThanOrEqual(4.5)
        // The tile's icon is the rail colour on the hue
        expect(contrast(theme.rail, theme[`group-${group}`]), `${group} tile`).toBeGreaterThanOrEqual(3)
      }
    })

    it('keeps chart series visible on the canvas (3:1 for graphics)', () => {
      for (const series of ['chart-1', 'chart-2', 'chart-3']) {
        expect(contrast(theme[series], theme.canvas), `${series} on canvas`).toBeGreaterThanOrEqual(3)
      }
    })

    it('keeps each lead stage accent visible on the canvas and the chrome band (3:1 for graphics)', () => {
      for (const stage of ['new', 'contacted', 'appointment', 'met', 'proposal', 'submitted', 'issued', 'lost']) {
        for (const surface of ['canvas', 'chrome'])
          expect(contrast(theme[`stage-${stage}`], theme[surface]), `${stage} on ${surface}`).toBeGreaterThanOrEqual(3)
      }
    })

    it('keeps errors readable and control borders visible', () => {
      expect(contrast(theme.alert, theme['alert-band'])).toBeGreaterThanOrEqual(4.5)
      expect(contrast(theme.alert, theme.canvas)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(theme.hairline, theme.canvas)).toBeGreaterThanOrEqual(3)
    })

    it('makes any accent readable', () => {
      const surfaces = { canvas: theme.canvas, chrome: theme.chrome }
      for (const accent of [...ACCENT_PRESETS.map((preset) => preset.color), ...CUSTOM_ACCENTS]) {
        const { primary, deep, onPrimary, hero, band } = deriveAccent(accent, surfaces)
        expect(contrast(primary, theme.canvas), `${accent} link on canvas`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(primary, theme.chrome), `${accent} link on chrome`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(onPrimary, primary), `${accent} button label`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(onPrimary, deep), `${accent} button hover`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(theme['on-hero'], hero), `${accent} hero text`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(deep, band), `${accent} badge text`).toBeGreaterThanOrEqual(4.5)
        // Decided 30/11/2026: the chosen-item band follows the accent and keeps its text readable
        expect(contrast(primary, band), `${accent} active tab`).toBeGreaterThanOrEqual(4.5)
      }
    })
  })

  it('lists every colour, so a nested sample never inherits from the active theme', () => {
    const overridable = Object.keys(base).filter((name) => !name.startsWith('panel-'))
    for (const match of css.matchAll(/\[data-theme='(\w+)'\] \{([\s\S]*?)\}/g)) {
      expect(Object.keys(tokens(match[2])).sort(), match[1]).toEqual(overridable.sort())
    }
  })

  it('changes colours only: no theme overrides radius, type or spacing', () => {
    for (const match of css.matchAll(/\[data-theme='\w+'\] \{([\s\S]*?)\}/g)) {
      const names = [...match[1].matchAll(/^\s*([\w-]+):/gm)].map((property) => property[1])
      for (const name of names) expect(name === 'color-scheme' || name.startsWith('--color-'), name).toBe(true)
    }
  })

  it('leaves the default accent untouched on the light theme', () => {
    const { primary } = deriveAccent('#0057d2', { canvas: base.canvas, chrome: base.chrome })
    expect(primary).toBe('#0057d2')
  })
})
