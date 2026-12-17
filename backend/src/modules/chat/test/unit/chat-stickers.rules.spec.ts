import { STICKERS, stickerAlone } from '../../shared/chat-stickers.rules.js';

/** Decided 18/12/2026 (owner): stickers in the chat. */
describe('chat stickers', () => {
  it('a sticker goes alone: no text, no file', () => {
    expect(stickerAlone({ sticker: 'like', body: '', fileCount: 0 })).toBe(
      true,
    );
    expect(stickerAlone({ sticker: 'like', body: 'chào', fileCount: 0 })).toBe(
      false,
    );
    expect(stickerAlone({ sticker: 'like', body: '', fileCount: 1 })).toBe(
      false,
    );
    expect(stickerAlone({ body: 'chào', fileCount: 2 })).toBe(true);
  });

  it('the set holds the quick thumbs-up and 16 others, each once', () => {
    expect(STICKERS).toContain('like');
    expect(new Set(STICKERS).size).toBe(17);
  });
});
