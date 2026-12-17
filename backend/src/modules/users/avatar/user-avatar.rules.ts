/** Decided 18/12/2026 (owner): a person's own photo, shown round across the app. */
export const AVATAR_RULES = {
  /** What a phone photo may weigh before it is re-encoded. */
  maxBytes: 5 * 1024 * 1024,
  /** A larger picture is refused before it is opened in full. */
  maxPixels: 40_000_000,
  /** The square kept, twice the largest size it shows at. */
  edge: 256,
} as const;

/** The type, from the first bytes of the file and never from its name: JPEG, PNG or WebP. */
export function isAvatarImage(bytes: Buffer): boolean {
  if (bytes.length < 12) return false;
  const at = (offset: number, values: number[]) =>
    values.every((value, index) => bytes[offset + index] === value);
  if (at(0, [0xff, 0xd8, 0xff])) return true;
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return true;
  return (
    bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
    bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  );
}
