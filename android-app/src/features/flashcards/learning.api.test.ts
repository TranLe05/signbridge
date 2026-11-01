import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthExpiredError, ensureAuthSession, recoverAuthSessionAfter401 } from '../auth/auth.service'
import { fetchLearningProgress, submitLearningAnswer } from './learning.api'

vi.mock('../auth/auth.service', () => ({
  AuthExpiredError: class AuthExpiredError extends Error {},
  ensureAuthSession: vi.fn(),
  recoverAuthSessionAfter401: vi.fn(),
}))
const session = { tokenType: 'Bearer', accessToken: 'test-old-token' }
const progress = {
  summary: { totalSigns: 215, studiedSigns: 1, rememberedSigns: 0, correctAnswers: 2, incorrectAnswers: 1 },
  items: [{ signId: 'sign-1', word: 'Bạn', correctCount: 2, incorrectCount: 1, remembered: false, lastReviewedAt: null }],
}
const response = (status = 200, data: unknown = progress) => new Response(JSON.stringify({ data }), { status })
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test.invalid/api/v1/')
  fetchMock = vi.fn().mockResolvedValue(response())
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(ensureAuthSession).mockResolvedValue(session as Awaited<ReturnType<typeof ensureAuthSession>>)
  vi.mocked(recoverAuthSessionAfter401).mockResolvedValue({ ...session, accessToken: 'test-new-token' } as Awaited<ReturnType<typeof recoverAuthSessionAfter401>>)
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers() })

describe('Learning progress HTTP and session handling', () => {
  it('reads real progress with auth/no-store and requested limit', async () => {
    await expect(fetchLearningProgress(500)).resolves.toEqual(progress)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.test.invalid/api/v1/learning/progress?limit=500')
    expect(init.method).toBe('GET')
    expect(init.cache).toBe('no-store')
    expect(init.headers.Authorization).toBe('Bearer test-old-token')
  })
  it('refreshes a failed GET once and uses the renewed token', async () => {
    fetchMock.mockResolvedValueOnce(response(401)).mockResolvedValueOnce(response())
    await expect(fetchLearningProgress()).resolves.toEqual(progress)
    expect(recoverAuthSessionAfter401).toHaveBeenCalledExactlyOnceWith('test-old-token')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer test-new-token')
  })
  it('stops after a second 401', async () => {
    fetchMock.mockResolvedValue(response(401))
    await expect(fetchLearningProgress()).rejects.toBeInstanceOf(AuthExpiredError)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('does not automatically replay an answer POST after 401', async () => {
    fetchMock.mockResolvedValue(response(401))
    await expect(submitLearningAnswer('sign-1', 'sign-2')).rejects.toBeInstanceOf(AuthExpiredError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(recoverAuthSessionAfter401).not.toHaveBeenCalled()
  })
  it.each([403, 429, 500])('keeps HTTP %i as an error, rather than empty progress', async status => {
    fetchMock.mockResolvedValue(response(status))
    await expect(fetchLearningProgress()).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it.each([
    { ...progress, summary: { ...progress.summary, rememberedSigns: 2 } },
    { ...progress, summary: { ...progress.summary, correctAnswers: -1 } },
    { ...progress, items: [progress.items[0], progress.items[0]] },
    { ...progress, items: [{ ...progress.items[0], lastReviewedAt: 'bad date' }] },
  ])('rejects malformed progress data', async data => {
    fetchMock.mockResolvedValue(response(200, data))
    await expect(fetchLearningProgress()).rejects.toThrow('không hợp lệ')
  })
  it('does not turn malformed JSON into zero counts', async () => {
    fetchMock.mockResolvedValue(new Response('invalid json', { status: 200 }))
    await expect(fetchLearningProgress()).rejects.toThrow('JSON không hợp lệ')
  })
  it('accepts real zero progress', async () => {
    const empty = { summary: { totalSigns: 215, studiedSigns: 0, rememberedSigns: 0, correctAnswers: 0, incorrectAnswers: 0 }, items: [] }
    fetchMock.mockResolvedValue(response(200, empty))
    await expect(fetchLearningProgress()).resolves.toEqual(empty)
  })
  it('aborts before any fetch when the caller already left the page', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(fetchLearningProgress(500, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('does not send the renewed GET if aborted during refresh', async () => {
    const controller = new AbortController()
    fetchMock.mockResolvedValue(response(401))
    vi.mocked(recoverAuthSessionAfter401).mockImplementation(async () => {
      controller.abort()
      return session as Awaited<ReturnType<typeof recoverAuthSessionAfter401>>
    })
    await expect(fetchLearningProgress(500, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('times out rather than leaving loading indefinitely', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true })
    }))
    const pending = expect(fetchLearningProgress()).rejects.toThrow('phản hồi quá lâu')
    await vi.advanceTimersByTimeAsync(15_000)
    await pending
  })
})
