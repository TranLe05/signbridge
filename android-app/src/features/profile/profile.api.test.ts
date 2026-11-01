import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthExpiredError, ensureAuthSession, getStoredSession, recoverAuthSessionAfter401 } from '../auth/auth.service'
import { fetchProfile, makeProfilePatch, ProfileSaveUnconfirmedError, ProfileValidationError, updateProfile, type Profile, type ProfilePatch } from './profile.api'

vi.mock('../auth/auth.service', () => ({
  AuthExpiredError: class AuthExpiredError extends Error {}, ensureAuthSession: vi.fn(), getStoredSession: vi.fn(), recoverAuthSessionAfter401: vi.fn(),
}))
const profile: Profile = { id: 'user-1', email: 'user@example.com', emailVerified: true, displayName: 'An', preferredRegion: 'south' }
const session = { accessToken: 'test-old-token', refreshToken: 'test-refresh', tokenType: 'Bearer', expiresIn: 1800, expiresAt: 123456,
  user: { ...profile, authProvider: 'password', createdAt: '2026-01-01T00:00:00Z' } }
const response = (status = 200, user: unknown = profile) => new Response(JSON.stringify({ data: { user } }), { status })
let fetchMock: ReturnType<typeof vi.fn>, storageSet: ReturnType<typeof vi.fn>
beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv('VITE_API_BASE_URL', 'https://api.test.invalid/api/v1/')
  fetchMock = vi.fn().mockResolvedValue(response()); vi.stubGlobal('fetch', fetchMock)
  storageSet = vi.fn(); vi.stubGlobal('localStorage', { setItem: storageSet })
  vi.mocked(ensureAuthSession).mockResolvedValue(session)
  vi.mocked(getStoredSession).mockReturnValue(session)
  vi.mocked(recoverAuthSessionAfter401).mockResolvedValue({ ...session, accessToken: 'test-renewed-token' })
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers() })
const signal = () => new AbortController().signal

describe('Profile edit payload', () => {
  it('sends only actual differences and trims display name', () => {
    expect(makeProfilePatch(profile, ' An ', 'south')).toEqual({})
    expect(makeProfilePatch(profile, ' Bình ', 'south')).toEqual({ displayName: 'Bình' })
    expect(makeProfilePatch(profile, 'An', 'north')).toEqual({ preferredRegion: 'north' })
  })
  it('clears optional values explicitly with null', () => {
    expect(makeProfilePatch(profile, '   ', '')).toEqual({ displayName: null, preferredRegion: null })
  })
  it('validates code-point length and does not erase an unknown existing region', () => {
    expect(makeProfilePatch(profile, '😀'.repeat(120), 'south')).toHaveProperty('displayName')
    expect(() => makeProfilePatch(profile, '😀'.repeat(121), 'south')).toThrow(ProfileValidationError)
    expect(makeProfilePatch({ ...profile, preferredRegion: 'future-region' }, 'Bình', 'future-region')).toEqual({ displayName: 'Bình' })
    expect(() => makeProfilePatch(profile, 'An', 'invalid')).toThrow(ProfileValidationError)
  })
})

describe('Profile HTTP and cached name', () => {
  it('reads GET /me with auth and no-store, rather than inferred local data', async () => {
    await expect(fetchProfile(signal())).resolves.toEqual(profile)
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.test.invalid/api/v1/me')
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'GET', cache: 'no-store', headers: { Authorization: 'Bearer test-old-token' } })
  })
  it('refreshes a GET once, stops after another 401', async () => {
    fetchMock.mockResolvedValueOnce(response(401)).mockResolvedValueOnce(response())
    await expect(fetchProfile(signal())).resolves.toEqual(profile)
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer test-renewed-token')
    expect(recoverAuthSessionAfter401).toHaveBeenCalledTimes(1)
    fetchMock.mockReset().mockResolvedValue(response(401))
    await expect(fetchProfile(signal())).rejects.toBeInstanceOf(AuthExpiredError)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('does not replay a PATCH after 401', async () => {
    fetchMock.mockResolvedValue(response(401))
    await expect(updateProfile({ displayName: 'Bình' }, signal())).rejects.toBeInstanceOf(AuthExpiredError)
    expect(fetchMock).toHaveBeenCalledTimes(1); expect(recoverAuthSessionAfter401).not.toHaveBeenCalled()
  })
  it('whitelists body fields, uses server response and preserves session credentials', async () => {
    fetchMock.mockResolvedValue(response(200, { ...profile, displayName: 'Bình' }))
    const result = await updateProfile({ displayName: ' Bình ', role: 'admin', email: 'other@example.com', userMode: 'anything' } as ProfilePatch, signal())
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ displayName: 'Bình' })
    expect(result.displayName).toBe('Bình')
    const saved = JSON.parse(storageSet.mock.calls[0][1])
    expect(saved).toEqual({ ...session, user: { ...session.user, displayName: 'Bình' } })
  })
  it.each([null, { ...session, user: { ...session.user, id: 'other-user' } }])('never restores logged-out or overwrites a different account cache', async current => {
    vi.mocked(getStoredSession).mockReturnValue(current)
    await updateProfile({ displayName: 'Bình' }, signal())
    expect(storageSet).not.toHaveBeenCalled()
  })
  it('does not report DB save as failed when local cache is blocked', async () => {
    storageSet.mockImplementation(() => { throw Error('storage blocked') })
    await expect(updateProfile({ displayName: 'An' }, signal())).resolves.toEqual(profile)
  })
  it.each([403, 422, 429])('keeps known HTTP %i rejection distinct from save confirmation', async status => {
    fetchMock.mockResolvedValue(response(status))
    await expect(updateProfile({ displayName: 'An' }, signal())).rejects.not.toBeInstanceOf(ProfileSaveUnconfirmedError)
    expect(storageSet).not.toHaveBeenCalled()
  })
  it('uses a validation error on 422', async () => {
    fetchMock.mockResolvedValue(response(422))
    await expect(updateProfile({ preferredRegion: 'north' }, signal())).rejects.toBeInstanceOf(ProfileValidationError)
  })
  it.each([response(500), new Response('bad-json', { status: 200 }), response(200, { ...profile, emailVerified: 'bad' }), response(200, { ...profile, id: 'wrong-user' })])('does not claim successful PATCH when the response is unconfirmed', async result => {
    fetchMock.mockResolvedValue(result)
    await expect(updateProfile({ displayName: 'Bình' }, signal())).rejects.toBeInstanceOf(ProfileSaveUnconfirmedError)
    expect(storageSet).not.toHaveBeenCalled()
  })
  it('does not retry network loss during PATCH', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'))
    await expect(updateProfile({ displayName: 'Bình' }, signal())).rejects.toBeInstanceOf(ProfileSaveUnconfirmedError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('rejects malformed GET data and cross-account response', async () => {
    fetchMock.mockResolvedValue(response(200, { ...profile, id: 'other-user' }))
    await expect(fetchProfile(signal())).rejects.toThrow('không khớp')
    fetchMock.mockResolvedValue(response(200, { ...profile, preferredRegion: 10 }))
    await expect(fetchProfile(signal())).rejects.toThrow('không hợp lệ')
  })
  it('rejects empty and invalid patches before HTTP', () => {
    expect(() => updateProfile({}, signal())).toThrow(ProfileValidationError)
    expect(() => updateProfile({ displayName: 'A'.repeat(121) }, signal())).toThrow(ProfileValidationError)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('aborts before starting and does not update cache', async () => {
    const controller = new AbortController(); controller.abort()
    await expect(fetchProfile(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).not.toHaveBeenCalled(); expect(storageSet).not.toHaveBeenCalled()
  })
  it('marks a timed-out PATCH unconfirmed', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true })
    }))
    const pending = expect(updateProfile({ displayName: 'Bình' }, signal())).rejects.toBeInstanceOf(ProfileSaveUnconfirmedError)
    await vi.advanceTimersByTimeAsync(15_000); await pending
  })
})
