import { beforeEach, expect, it, vi } from 'vitest'
import { getSignDetail } from '../dictionary/catalog.service'
import { loadCatalogVideos, type CatalogVideo } from '../dictionary/catalog-video.service'
import type { CatalogSignDetail, CatalogMotion } from '../dictionary/catalog.type'
import type { TextToSignResult, TextToSignToken } from './text-to-sign.service'
import { assembleSequenceMedia, loadSequenceMedia } from './sequence-media.service'
vi.mock('../dictionary/catalog.service', () => ({ getSignDetail: vi.fn() }))
vi.mock('../dictionary/catalog-video.service', async original => ({ ...await original<object>(), loadCatalogVideos: vi.fn() }))
const token = (id: string): TextToSignToken => ({ token: id, signId: id, signName: id, status: 'missing_motion', motionIds: [] })
const motion = (id: string, region = 'south') => ({ id: 'm-' + id, signId: id, region }) as CatalogMotion
const detail = (id: string, motions: CatalogMotion[] = []) => ({ id, key: id, region: 'south', motions }) as CatalogSignDetail
const video = (id: string): CatalogVideo => ({ signId: id, signKey: id, region: 'south', videoUrl: 'https://app.signbridge.id.vn/videos/sol/south/' + id + '.mp4' })
beforeEach(() => { vi.resetAllMocks(); vi.mocked(loadCatalogVideos).mockResolvedValue([]) })
it('preserves order and repeated words, prefers motion and allows video-only words', () => {
  const unknown: TextToSignToken = { token: 'nhé', signId: null, signName: null, status: 'unknown_token', motionIds: [] }
  const result = { sourceText: 'tôi đi tôi nhé', sequence: [token('toi'), token('di'), token('toi'), unknown] }
  const steps = assembleSequenceMedia(result, new Map([['toi', detail('toi', [motion('toi')])], ['di', detail('di')]]), [video('toi'), video('di')])
  expect(steps.map(step => step.token)).toEqual(['toi', 'di', 'toi', 'nhé'])
  expect(steps[0].motions).toHaveLength(1); expect(steps[0].video).not.toBeNull()
  expect(steps[1].motions).toHaveLength(0); expect(steps[1].video?.signId).toBe('di')
  expect(steps[3].issue).toBe('unknown'); expect(steps[3].video).toBeNull()
})
it('does not substitute a video with a mismatched canonical UUID', () => {
  const result = { sourceText: 'Bàn', sequence: [token('ban')] }
  const steps = assembleSequenceMedia(result, new Map([['ban', detail('ban')]]), [{ ...video('ban'), signId: 'different-ban' }])
  expect(steps[0].video).toBeNull(); expect(steps[0].issue).toBe('unavailable')
})
it('does not substitute another region or another sign detail', () => {
  const result = { sourceText: 'tôi', sequence: [token('toi')] }
  expect(assembleSequenceMedia(result, new Map([['toi', detail('toi', [motion('toi', 'north')])]]), [video('toi')])[0].motions).toHaveLength(0)
  expect(assembleSequenceMedia(result, new Map([['toi', detail('other')]]), [video('toi')])[0].issue).toBe('load')
})
it('fetches repeated signs once with at most four concurrent catalog reads', async () => {
  let active = 0, maximum = 0
  vi.mocked(getSignDetail).mockImplementation(async id => { active++; maximum = Math.max(maximum, active); await Promise.resolve(); active--; return detail(id, [motion(id)]) })
  const result: TextToSignResult = { sourceText: 'test', sequence: [...Array.from({ length: 10 }, (_, i) => token('sign-' + i)), token('sign-0')] }
  const steps = await loadSequenceMedia(result, new AbortController().signal)
  expect(getSignDetail).toHaveBeenCalledTimes(10); expect(maximum).toBeLessThanOrEqual(4)
  expect(steps).toHaveLength(11); expect(steps.every(step => step.motions.length)).toBe(true)
})
it('retains usable signs when one catalog read fails', async () => {
  vi.mocked(getSignDetail).mockImplementation(async id => { if (id === 'bad') throw Error('offline'); return detail(id, [motion(id)]) })
  const steps = await loadSequenceMedia({ sourceText: 'test', sequence: [token('good'), token('bad')] }, new AbortController().signal)
  expect(steps[0].motions).toHaveLength(1); expect(steps[1].issue).toBe('load')
})
it('stops before network reads for an already-aborted request', async () => {
  const controller = new AbortController(); controller.abort()
  await expect(loadSequenceMedia({ sourceText: 'test', sequence: [token('toi')] }, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(getSignDetail).not.toHaveBeenCalled(); expect(loadCatalogVideos).not.toHaveBeenCalled()
})
