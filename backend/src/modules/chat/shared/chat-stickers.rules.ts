/**
 * Decided 18/12/2026 (owner): stickers in the chat, Microsoft Fluent Emoji 3D (MIT). A message keeps
 * only the sticker's code, never an image or an address, so only these codes are accepted; the
 * images ship with the web app. `like` is the quick thumbs-up of an empty message box.
 */
export const STICKERS = [
  'like',
  'thanks',
  'congrats',
  'cheer',
  'ok',
  'called',
  'meet',
  'meeting',
  'busy',
  'awesome',
  'haha',
  'sorry',
  'love',
  'wow',
  'sad',
  'birthday',
  'morning',
] as const;

export type Sticker = (typeof STICKERS)[number];

/** A sticker message carries nothing else: no text, no file. */
export const stickerAlone = (input: {
  sticker?: string;
  body: string;
  fileCount: number;
}): boolean => !input.sticker || (!input.body && input.fileCount === 0);
