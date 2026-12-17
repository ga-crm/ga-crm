import { tDynamic } from '../i18n'

/**
 * Decided 18/12/2026 (owner): chat stickers, Microsoft Fluent Emoji 3D (MIT, `assets/stickers`). A
 * message carries only the code; the API accepts the same list (`chat-stickers.rules.ts`). `like` is
 * the quick thumbs-up sent from an empty message box.
 */
export const STICKER_GROUPS = {
  work: ['thanks', 'congrats', 'cheer', 'ok', 'called', 'meet', 'meeting', 'busy'],
  feelings: ['like', 'awesome', 'haha', 'love', 'wow', 'sorry', 'sad', 'birthday', 'morning'],
} as const

export type Sticker = (typeof STICKER_GROUPS)[keyof typeof STICKER_GROUPS][number]
export const STICKERS: readonly Sticker[] = [...STICKER_GROUPS.work, ...STICKER_GROUPS.feelings]

// Hashed addresses only: an image loads when it is first shown
const FILES = import.meta.glob<string>('../assets/stickers/*.webp', { eager: true, query: '?url', import: 'default' })

export const isSticker = (value: unknown): value is Sticker => typeof value === 'string' && (STICKERS as readonly string[]).includes(value)

export const stickerUrl = (id: Sticker): string => FILES[`../assets/stickers/${id}.webp`]

export const stickerLabel = (id: Sticker): string => tDynamic(`sticker.${id}`, id)

/** The sticker a message carries, if it is one. */
export const stickerOf = (message: { data: Record<string, unknown> | null }): Sticker | null => {
  const value = message.data?.sticker
  return isSticker(value) ? value : null
}

// The person's recent stickers, newest first, kept on this device
const RECENT_KEY = 'chatStickers:recent'
const RECENT_MAX = 8

export function recentStickers(): Sticker[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isSticker).slice(0, RECENT_MAX) : []
  } catch {
    return []
  }
}

export function rememberSticker(id: Sticker): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...recentStickers().filter((item) => item !== id)].slice(0, RECENT_MAX)))
  } catch {
    // A full or blocked storage only loses the recent list
  }
}
