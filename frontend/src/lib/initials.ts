/** The letters an avatar shows: the first and last words that hold a letter ("Quản trị viên 9" → "QV"). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => /\p{L}/u.test(word))
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words
  return letters.map((word) => word[0].toUpperCase()).join('') || '?'
}
