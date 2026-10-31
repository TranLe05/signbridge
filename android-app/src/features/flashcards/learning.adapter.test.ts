import { beforeEach, describe, expect, it, vi } from 'vitest'
import { learningBackendAdapter } from './learning.adapter'
import { fetchLearningDeck } from './learning.api'
import { loadCatalogVideos } from '../dictionary/catalog-video.service'

vi.mock('./learning.api', () => ({ fetchLearningDeck: vi.fn(), fetchLearningProgress: vi.fn() }))
vi.mock('../dictionary/catalog-video.service', async importOriginal => ({
  ...await importOriginal<typeof import('../dictionary/catalog-video.service')>(),
  loadCatalogVideos: vi.fn(),
}))
const video = { signId: 'video-sign', signKey: 'video_key', region: 'south',
  videoUrl: 'https://app.signbridge.id.vn/videos/sol/south/video_key.mp4' }
const question = { signId: video.signId, motion: null, video,
  options: [{ signId: video.signId, word: 'Bạn' }, { signId: 'other', word: 'Bàn' }] }

beforeEach(() => vi.resetAllMocks())

describe('Dictionary-backed Flashcards', () => {
  it('keeps a video-only sign in practice and preserves answer identity', async () => {
    vi.mocked(fetchLearningDeck).mockResolvedValue([question])
    vi.mocked(loadCatalogVideos).mockResolvedValue([video])
    const practice = await learningBackendAdapter.getPractice!('all', new AbortController().signal)
    expect(practice.questions).toHaveLength(1)
    expect(practice.questions[0].video).toEqual(video)
    expect(practice.questions[0].motions).toEqual([])
    expect(practice.questions[0].options.map(o => o.label)).toEqual(['Bạn', 'Bàn'])
    expect(loadCatalogVideos).toHaveBeenCalledTimes(1)
  })

  it('rejects a BE video absent from the Dictionary registry', async () => {
    vi.mocked(fetchLearningDeck).mockResolvedValue([question])
    vi.mocked(loadCatalogVideos).mockResolvedValue([])
    await expect(learningBackendAdapter.getPractice!('all', new AbortController().signal)).rejects.toThrow('không khớp')
  })

  it('rejects stale video UUIDs even if the key and URL look correct', async () => {
    vi.mocked(fetchLearningDeck).mockResolvedValue([question])
    vi.mocked(loadCatalogVideos).mockResolvedValue([{ ...video, signId: 'old-id' }])
    await expect(learningBackendAdapter.getPractice!('all', new AbortController().signal)).rejects.toThrow('khớp')
  })
})
