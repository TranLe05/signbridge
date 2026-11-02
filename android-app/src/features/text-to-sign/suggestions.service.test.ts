import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getSigns } from '../dictionary/catalog.service'
import type { CatalogSignsResult, CatalogSign } from '../dictionary/catalog.type'
import { getAvailableTextToSignWords } from './suggestions.service'
vi.mock('../dictionary/catalog.service', () => ({ getSigns: vi.fn() }))
const sign = (word: string) => ({ id: word, word }) as CatalogSign
const page = (words: string[], index = 1, total = 1): CatalogSignsResult => ({ items: words.map(sign), pagination: { page: index, pageSize: 100, totalItems: 215, totalPages: total } })
beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal('fetch', vi.fn(() => { throw new Error('No motion-only filter expected') })) })
afterEach(() => vi.unstubAllGlobals())
it('reads every Dictionary page and includes words without avatar motion', async () => {
  vi.mocked(getSigns).mockResolvedValueOnce(page(['Tôi', 'Bạn'], 1, 3)).mockResolvedValueOnce(page(['Đi', 'Bàn'], 2, 3)).mockResolvedValueOnce(page(['Bác sĩ'], 3, 3))
  const signal = new AbortController().signal
  expect(await getAvailableTextToSignWords(signal)).toEqual(expect.arrayContaining(['Tôi', 'Đi', 'Bạn', 'Bàn', 'Bác sĩ']))
  expect(getSigns).toHaveBeenCalledTimes(3)
  expect(getSigns).toHaveBeenLastCalledWith({ page: 3, pageSize: 100 }, signal)
  expect(fetch).not.toHaveBeenCalled()
})
it('deduplicates equivalent labels without merging Bạn and Bàn', async () => {
  vi.mocked(getSigns).mockResolvedValue(page(['Bạn', 'Bàn', 'BẠN', 'Ba\u0300n', '', 'x'.repeat(201)]))
  const words = await getAvailableTextToSignWords(new AbortController().signal)
  expect(words).toHaveLength(2)
  expect(words).toContain('Bạn'); expect(words).toContain('Bàn')
})
it('does not return a partial list as the full Dictionary if a later page fails', async () => {
  vi.mocked(getSigns).mockResolvedValueOnce(page(['Tôi'], 1, 2)).mockRejectedValueOnce(new Error('offline'))
  await expect(getAvailableTextToSignWords(new AbortController().signal)).rejects.toThrow('offline')
})
it('stops between pages when cancelled', async () => {
  const controller = new AbortController()
  vi.mocked(getSigns).mockImplementationOnce(async () => { controller.abort(); return page(['Tôi'], 1, 2) })
  await expect(getAvailableTextToSignWords(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(getSigns).toHaveBeenCalledTimes(1)
})
