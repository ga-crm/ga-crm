import { describe, expect, it } from 'vitest'
import { addMessage, attachmentProblem, fileSize, flattenPages, imagesOf, noteTyping, seenSummary, sensitiveNumbers, stopTyping, systemText, typingIn } from '../src/lib/chat'
import type { MessagePages } from '../src/lib/chat'
import type { ChatMember, ChatMessage } from '../src/lib/types'

const message = (seq: number, body = `tin ${seq}`): ChatMessage => ({
  conversationId: 'c',
  seq,
  id: `m${seq}`,
  senderId: 'u',
  senderName: 'Lan',
  kind: 'TEXT',
  body,
  data: {},
  mentions: [],
  editedAt: null,
  deletedAt: null,
  createdAt: '2026-11-14T03:00:00Z',
})
const pages = (...groups: number[][]): MessagePages => ({
  pages: groups.map((seqs) => ({ items: seqs.map((seq) => message(seq)), hasMore: false })),
  pageParams: groups.map(() => undefined),
})

describe('chat', () => {
  it('lists loaded pages oldest first', () => {
    expect(flattenPages(pages([3, 4], [1, 2])).map((item) => item.seq)).toEqual([1, 2, 3, 4])
  })

  it('adds the next message, replaces one already there, and reports a gap', () => {
    const data = pages([1, 2])
    expect(flattenPages(addMessage(data, message(3)).data).map((item) => item.seq)).toEqual([1, 2, 3])
    const edited = addMessage(data, message(2, 'đã sửa')).data
    expect(flattenPages(edited)[1].body).toBe('đã sửa')
    expect(addMessage(data, message(5)).gap).toBe(true)
  })

  it('decided 22/12/2026: the image preview steps through the images of the messages, not files nor recalled ones', () => {
    const file = (id: string, kind: 'IMAGE' | 'FILE' = 'IMAGE') => ({ id, name: `${id}.png`, size: 1, contentType: 'image/png', kind })
    const list = [
      { ...message(1), data: { files: [file('a'), file('b')] } },
      { ...message(2), data: { files: [file('doc', 'FILE')] } },
      { ...message(3), data: { files: [file('gone')] }, deletedAt: '2026-11-14T03:05:00Z' },
      { ...message(4), data: { files: [file('c')] } },
    ]
    expect(imagesOf(list).map((image) => image.file.id)).toEqual(['a', 'b', 'c'])
    expect(imagesOf(list)[0]).toMatchObject({ senderName: 'Lan', createdAt: '2026-11-14T03:00:00Z' })
  })

  it('decided 22/12/2026: a message is seen by whoever read up to it, by all once every active member has', () => {
    const member = (id: string, lastReadSeq: number, active = true) => ({ id, name: id, lastReadSeq, active }) as ChatMember
    expect(seenSummary([member('a', 4)], 5)).toEqual({ seen: [], all: false })
    expect(seenSummary([member('a', 5), member('b', 2)], 5)).toMatchObject({ seen: [{ id: 'a' }], all: false })
    // Someone whose account is closed cannot read any more
    expect(seenSummary([member('a', 5), member('b', 2, false)], 5).all).toBe(true)
    expect(seenSummary([], 5).all).toBe(false)
  })

  it('words system messages with the names stored at the time', () => {
    const text = systemText({
      data: { event: 'removed', actorName: 'Lan', userIds: ['a', 'b'], names: { a: 'Hùng', b: 'Mai' } },
    })
    expect(text).toContain('Lan')
    expect(text).toContain('Hùng, Mai')
  })

  it('K4: warns on ID card and bank account numbers, not on phone numbers', () => {
    expect(sensitiveNumbers('CCCD 012345678901')).toEqual(['idCard'])
    expect(sensitiveNumbers('CCCD 0123 4567 8901')).toEqual(['idCard'])
    expect(sensitiveNumbers('STK 19031234567890 Techcombank')).toEqual(['bankAccount'])
    expect(sensitiveNumbers('Gọi 0912345678 hoặc 84912345678')).toEqual([])
    expect(sensitiveNumbers('Hẹn lúc 9 giờ, phòng 302')).toEqual([])
  })

  it('K8: refuses other types and files over 10 MB before uploading', () => {
    expect(attachmentProblem({ name: 'Hợp đồng.PDF', size: 1_000 })).toBeNull()
    expect(attachmentProblem({ name: 'logo.svg', size: 1_000 })).toContain('logo.svg')
    expect(attachmentProblem({ name: 'scan.jpg', size: 11 * 1024 * 1024 })).toContain('10 MB')
    expect(fileSize(2_516_582)).toBe('2,4 MB')
    expect(fileSize(300)).toBe('1 KB')
  })

  it('forgets typing after 5 seconds or when the person sends', () => {
    noteTyping('c1', 'u1', 1_000)
    expect(typingIn('c1', 2_000)).toEqual(['u1'])
    expect(typingIn('c1', 7_000)).toEqual([])
    noteTyping('c2', 'u2', 1_000)
    stopTyping('c2', 'u2')
    expect(typingIn('c2', 2_000)).toEqual([])
  })
})

/** Decided 18/12/2026 (owner): Fluent stickers in the chat. */
describe('chat stickers', () => {
  it('knows the stickers of the set only, each with an image and a Vietnamese name', async () => {
    const { STICKERS, isSticker, stickerLabel, stickerOf, stickerUrl } = await import('../src/lib/stickers')
    expect(STICKERS).toHaveLength(17)
    for (const id of STICKERS) {
      expect(stickerUrl(id)).toBeTruthy()
      expect(stickerLabel(id)).not.toBe(id)
    }
    expect(isSticker('https://example.com/a.png')).toBe(false)
    expect(stickerOf({ data: { sticker: 'thanks' } })).toBe('thanks')
    expect(stickerOf({ data: { sticker: 'nope' } })).toBeNull()
    expect(stickerOf({ data: null })).toBeNull()
  })
})
