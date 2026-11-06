import { afterEach, describe, expect, it, vi } from 'vitest'
import { findCatalogVideo, isCatalogVideo, loadCatalogVideos } from './catalog-video.service'

const video = { signId: 'first-id', signKey: 'first_key', region: 'south',
  videoUrl: 'https://assets.signbridge.id.vn/videos/sol/south/first_key.mp4' }

afterEach(() => vi.unstubAllGlobals())

describe('shared Dictionary video mapping', () => {
  it('uses exact ID, key and region and rejects a stale catalog identity', () => {
    expect(findCatalogVideo([video], video.signId, video.signKey, 'south')).toEqual(video)
    expect(findCatalogVideo([video], video.signId, video.signKey, 'north')).toBeNull()
    expect(() => findCatalogVideo([video], 'different-id', video.signKey, 'south')).toThrow()
    expect(isCatalogVideo(video)).toBe(true)
    expect(isCatalogVideo({ ...video, videoUrl: 'https://external.example/answer.mp4' })).toBe(false)
    expect(isCatalogVideo({ ...video, videoUrl: 'https://app.signbridge.id.vn/videos/sol/south/first_key.mp4' })).toBe(false)
    expect(isCatalogVideo({ ...video, videoUrl: 'https://assets.signbridge.id.vn/videos/sol/south/other.mp4' })).toBe(false)
  })

  it('loads the existing Dictionary manifest and rejects duplicate keys', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ version: 1, items: [video] }) })
    vi.stubGlobal('fetch', fetchMock)
    expect(await loadCatalogVideos(new AbortController().signal)).toEqual([video])
    expect(fetchMock.mock.calls[0][0]).toMatch(/videos\/sol\/south\/catalog-videos.json$/)
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ version: 1, items: [video, video] }) })
    await expect(loadCatalogVideos(new AbortController().signal)).rejects.toThrow('trùng lặp')
  })
})
