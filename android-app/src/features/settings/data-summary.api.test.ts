import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthExpiredError, ensureAuthSession, recoverAuthSessionAfter401 } from '../auth/auth.service'
import { fetchDataSummary, parseDataSummary } from './data-summary.api'

vi.mock('../auth/auth.service', () => ({
  AuthExpiredError: class AuthExpiredError extends Error {}, ensureAuthSession: vi.fn(), recoverAuthSessionAfter401: vi.fn(),
}))
const data = { uploaded: 12, qaAccepted: 6, trainingEligible: 3, commercialUseEligible: 0 }
const session = { accessToken: 'test-old', refreshToken: 'test-refresh', tokenType: 'Bearer', expiresIn: 1800, expiresAt: 123456,
  user: { id: 'user-1', email: 'user@example.com', emailVerified: true, displayName: 'An', authProvider: 'password', createdAt: '2026-01-01T00:00:00Z' } }
const response = (status = 200, value: unknown = data) => new Response(JSON.stringify({ data: value }), { status })
let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv('VITE_API_BASE_URL', 'https://api.test.invalid/api/v1/')
  fetchMock = vi.fn().mockResolvedValue(response()); vi.stubGlobal('fetch', fetchMock)
  vi.mocked(ensureAuthSession).mockResolvedValue(session)
  vi.mocked(recoverAuthSessionAfter401).mockResolvedValue({ ...session, accessToken: 'test-renewed' })
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers() })
const signal = () => new AbortController().signal

describe('Read-only personal contribution summary', () => {
  it('reads exact server counts with authenticated GET and no-store', async () => {
    await expect(fetchDataSummary(signal())).resolves.toEqual(data)
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.test.invalid/api/v1/me/data-summary')
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'GET', cache: 'no-store', headers: { Authorization: 'Bearer test-old' } })
    expect(fetchMock.mock.calls[0][1].body).toBeUndefined()
  })
  it('accepts genuine zero counts and returns only known fields', () => {
    expect(parseDataSummary({ uploaded: 0, qaAccepted: 0, trainingEligible: 0, commercialUseEligible: 0, extra: 'ignored' })).toEqual({ uploaded: 0, qaAccepted: 0, trainingEligible: 0, commercialUseEligible: 0 })
  })
  it.each([
    null,
    { ...data, uploaded: '12' },
    { ...data, qaAccepted: -1 },
    { ...data, trainingEligible: 1.5 },
    { ...data, uploaded: Number.MAX_SAFE_INTEGER + 1 },
    { ...data, qaAccepted: 13 },
    { ...data, trainingEligible: 7 },
    { ...data, commercialUseEligible: 4 },
  ])('rejects malformed or inconsistent counters instead of inventing counts', value => {
    expect(() => parseDataSummary(value)).toThrow('không hợp lệ')
  })
  it('refreshes once after GET 401 and sends the renewed credential', async () => {
    fetchMock.mockResolvedValueOnce(response(401)).mockResolvedValueOnce(response())
    await expect(fetchDataSummary(signal())).resolves.toEqual(data)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(recoverAuthSessionAfter401).toHaveBeenCalledExactlyOnceWith('test-old')
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer test-renewed')
  })
  it('stops after the second 401', async () => {
    fetchMock.mockResolvedValue(response(401))
    await expect(fetchDataSummary(signal())).rejects.toBeInstanceOf(AuthExpiredError)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it.each([403, 404, 429, 500])('does not turn HTTP %i into zero statistics', async status => {
    fetchMock.mockResolvedValue(response(status))
    await expect(fetchDataSummary(signal())).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('maps invalid JSON to a readable error', async () => {
    fetchMock.mockResolvedValue(new Response('invalid JSON', { status: 200 }))
    await expect(fetchDataSummary(signal())).rejects.toThrow('không hợp lệ')
  })
  it('maps network failure without returning empty data', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'))
    await expect(fetchDataSummary(signal())).rejects.toThrow('Không kết nối được máy chủ')
  })
  it('does not fetch when disclosure was already closed', async () => {
    const controller = new AbortController(); controller.abort()
    await expect(fetchDataSummary(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('aborts during session recovery without a second fetch', async () => {
    const controller = new AbortController(); fetchMock.mockResolvedValue(response(401))
    vi.mocked(recoverAuthSessionAfter401).mockImplementation(async () => { controller.abort(); return session })
    await expect(fetchDataSummary(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('times out rather than remaining in loading', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true })
    }))
    const pending = expect(fetchDataSummary(signal())).rejects.toThrow('phản hồi quá lâu')
    await vi.advanceTimersByTimeAsync(15_000); await pending
  })
})
