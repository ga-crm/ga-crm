import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../src/lib/api'
import { sendImages } from '../src/lib/usePickedImages'

const photo = (name: string) => new Blob([name])

describe('images of a lead being added (decided 30/12/2026)', () => {
  it('sends them one by one to the new lead, for its description, and says which one is going', async () => {
    const steps: number[] = []
    let going = 0
    const upload = vi.fn(async (leadId: string, image: Blob) => {
      expect(++going).toBe(1)
      await Promise.resolve()
      going -= 1
      return { id: `${leadId}-${image.size}`, width: 1, height: 1 }
    })
    const sent = await sendImages('lead', [photo('a'), photo('bb')], 'description', () => steps.push(steps.length + 1), upload)
    expect(sent).toEqual({ ids: ['lead-1', 'lead-2'], failed: 0, reason: null })
    expect(steps).toEqual([1, 2])
    expect(upload.mock.calls[0]).toHaveLength(5)
    expect((upload.mock.calls[0] as unknown[])[4]).toBe('description')
  })

  it('keeps those that arrived when one fails, and gives the first reason', async () => {
    const full = new ApiError(507, 'storage_disk_full')
    const upload = vi
      .fn()
      .mockRejectedValueOnce(full)
      .mockResolvedValueOnce({ id: 'second', width: 1, height: 1 })
      .mockRejectedValueOnce(new ApiError(0, 'network'))
    expect(await sendImages('lead', [photo('a'), photo('b'), photo('c')], 'note', () => undefined, upload)).toEqual({ ids: ['second'], failed: 2, reason: full })
  })
})
