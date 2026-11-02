import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { composeText } from './composition.service'
import { translateWithHistory, type TranslationEntry } from './translation.api'
import { resolveTextToSign, type TextToSignResult } from './text-to-sign.service'

vi.mock('./translation.api', () => ({ translateWithHistory: vi.fn() }))
vi.mock('./text-to-sign.service', async original => ({ ...await original<object>(), resolveTextToSign: vi.fn() }))
const history: TranslationEntry = { id: 'history-1', sourceText: 'tôi đi nhé', gloss: null, matchKind: 'unsupported', ruleVersion: 'v1', complete: false, missingTokens: [], createdAt: '2026-11-01T10:00:00Z' }
const result: TextToSignResult = { sourceText: 'tôi đi nhé', sequence: [
  { token: 'tôi', status: 'resolved', signId: 'toi', signName: 'Tôi', motionIds: ['m-toi'] },
  { token: 'đi', status: 'missing_motion', signId: 'di', signName: 'Đi', motionIds: [] },
  { token: 'nhé', status: 'unknown_token', signId: null, signName: null, motionIds: [] },
] }
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(translateWithHistory).mockResolvedValue(history)
  vi.mocked(resolveTextToSign).mockResolvedValue(result)
})
afterEach(() => vi.restoreAllMocks())
describe('Dictionary composition after sample lookup', () => {
  it('composes Tôi + Đi even when the sentence has no rule and preserves the missing particle', async () => {
    const signal = new AbortController().signal
    await expect(composeText('tôi đi nhé', signal)).resolves.toEqual({ result, historyId: 'history-1', mode: 'words' })
    expect(resolveTextToSign).toHaveBeenCalledExactlyOnceWith('tôi đi nhé', signal)
    expect(result.sequence[2].signId).toBeNull()
  })
  it('still uses a supplied sentence sample before word composition', async () => {
    vi.mocked(translateWithHistory).mockResolvedValue({ ...history, gloss: 'Tôi bạn đi', matchKind: 'draft-pattern' })
    const signal = new AbortController().signal
    expect((await composeText('tôi đi với bạn nhé', signal)).mode).toBe('sample')
    expect(resolveTextToSign).toHaveBeenCalledWith('Tôi bạn đi', signal)
  })
  it('does not silently remove negation or unknown words from the lookup request', async () => {
    const signal = new AbortController().signal
    await composeText('tôi không đi nhé', signal)
    expect(resolveTextToSign).toHaveBeenCalledWith('tôi không đi nhé', signal)
  })
  it('does not fabricate signs when every token is unknown', async () => {
    const unknown: TextToSignResult = { sourceText: 'zzzz', sequence: [{ token: 'zzzz', status: 'unknown_token', signId: null, signName: null, motionIds: [] }] }
    vi.mocked(resolveTextToSign).mockResolvedValue(unknown)
    expect((await composeText('zzzz', new AbortController().signal)).result).toEqual(unknown)
  })
  it('stops an aborted conversion before catalog lookup', async () => {
    const controller = new AbortController()
    vi.mocked(translateWithHistory).mockImplementation(async () => { controller.abort(); return history })
    await expect(composeText('tôi đi nhé', controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(resolveTextToSign).not.toHaveBeenCalled()
  })
  it('keeps a real history/API failure distinct from a missing sentence rule', async () => {
    vi.mocked(translateWithHistory).mockRejectedValue(new Error('Backend lỗi HTTP 503'))
    await expect(composeText('tôi đi nhé', new AbortController().signal)).rejects.toThrow('503')
    expect(resolveTextToSign).not.toHaveBeenCalled()
  })
})
