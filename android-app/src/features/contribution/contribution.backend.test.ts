import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { contributionUploadBackendAdapter, contributionReviewBackendAdapter, uploadPresignedVideo, loadContributionUploadConfiguration } from './contribution.backend'
import type { ContributionSubmission } from './contribution.service'
vi.mock('../auth/auth.service', async original => ({ ...await original<typeof import('../auth/auth.service')>(), ensureAuthSession: vi.fn(async () => ({ user: { id: 'owner' }, tokenType: 'Bearer', accessToken: 'private-token' })) }))
const reply = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status })
const notice = { policyVersion: 'v2', summary: ['Notice'], purposes: [
  { purpose: 'storage', required: true, title: 'Store', description: 'Private' },
  { purpose: 'qa_review', required: true, title: 'Review', description: 'QA' },
  { purpose: 'motion_publication', required: false, title: 'Motion', description: 'Avatar only' },
] }
class FakeXHR {
  static calls: FakeXHR[] = []
  headers: Record<string, string> = {}; status = 200; timeout = 0; upload: { onprogress: unknown } = { onprogress: null }
  onload: (() => void) | null = null; onerror = null; onabort: (() => void) | null = null; ontimeout = null
  open = vi.fn(); setRequestHeader(key: string, value: string) { this.headers[key] = value }
  send() { FakeXHR.calls.push(this); queueMicrotask(() => this.onload?.()) }
  abort() { this.onabort?.() }
}
const submission = (): ContributionSubmission => ({ clientRequestId: crypto.randomUUID(), signId: crypto.randomUUID(), video: new Blob(['private video'], { type: 'video/webm' }), durationSeconds: 2, meaning: 'Tôi', contentType: 'word', region: 'south', policyVersion: 'v2', consents: { storage: true, qa: true, training: false, commercial: false, motion: false } })
beforeEach(() => { vi.stubEnv('VITE_API_BASE_URL', 'https://api.test/api/v1'); vi.stubGlobal('fetch', vi.fn()); vi.stubGlobal('XMLHttpRequest', FakeXHR); FakeXHR.calls = [] })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
describe('real contribution API wiring', () => {
  it('uses published policy purposes and supported regions', async () => {
    vi.mocked(fetch).mockImplementation(async url => reply(String(url).endsWith('/config') ? { supportedRegions: ['south'] } : notice))
    const config = await loadContributionUploadConfiguration(new AbortController().signal)
    expect(config.policy.requiredPurposes).toEqual(['storage', 'qa'])
    expect(config.policy.availablePurposes).toEqual(['storage', 'qa', 'motion'])
    expect(config.policy.supportedRegions).toEqual(['south'])
  })
  it('retries completion without uploading twice and never sends auth to storage', async () => {
    let completions = 0
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      const path = new URL(String(url)).pathname
      if (path.endsWith('/policies/contribution')) return reply(notice)
      if (path.endsWith('/contributions')) return reply({ id: 'contribution', lifecycleStatus: 'draft' })
      if (path.endsWith('/consents')) return reply({})
      if (path.endsWith('/presign')) return reply({ uploadUrl: 'https://storage.test/signed', method: 'PUT', headers: { 'Content-Type': 'video/webm' }, expiresIn: 300, mediaId: 'media' })
      if (path.endsWith('/complete')) {
        const body = JSON.parse(init!.body as string); expect(body.sha256).toMatch(/^[a-f0-9]{64}$/)
        if (++completions === 1) return reply(null, 503)
        return reply({ id: 'contribution', lifecycleStatus: 'uploaded', createdAt: '2026-11-06T00:00:00Z' })
      }
      throw new Error(path)
    })
    const input = submission(); const options = { signal: new AbortController().signal, onProgress: vi.fn() }
    await expect(contributionUploadBackendAdapter.submitIdempotently(input, options)).rejects.toThrow()
    expect(await contributionUploadBackendAdapter.submitIdempotently(input, options)).toMatchObject({ id: 'contribution', status: 'pending' })
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/consents'))).toHaveLength(1)
    expect(FakeXHR.calls).toHaveLength(1)
    expect(FakeXHR.calls[0].headers).toEqual({ 'Content-Type': 'video/webm' })
    const consentCall = vi.mocked(fetch).mock.calls.find(([url]) => String(url).endsWith('/consents'))!
    expect(JSON.parse(consentCall[1]!.body as string).consents).toEqual([{ purpose: 'storage', granted: true }, { purpose: 'qa_review', granted: true }, { purpose: 'motion_publication', granted: false }])
  })
  it('does not silently accept a changed submission under the same key', async () => {
    vi.mocked(fetch).mockResolvedValue(reply(null, 503))
    const input = submission(); const options = { signal: new AbortController().signal, onProgress: vi.fn() }
    await expect(contributionUploadBackendAdapter.submitIdempotently(input, options)).rejects.toThrow()
    await expect(contributionUploadBackendAdapter.submitIdempotently({ ...input, region: 'north' }, options)).rejects.toThrow('thay đổi')
  })
  it('rejects forbidden headers and an already aborted upload', async () => {
    const media = { uploadUrl: 'https://storage.test/signed', mediaId: 'm', method: 'PUT', headers: { Authorization: 'Bearer leaked' }, expiresIn: 10 }
    await expect(uploadPresignedVideo(media, new Blob(['x']), new AbortController().signal, vi.fn())).rejects.toThrow('Header')
    expect(FakeXHR.calls).toHaveLength(0)
    const controller = new AbortController(); controller.abort()
    expect(() => uploadPresignedVideo(media, new Blob(['x']), controller.signal, vi.fn())).toThrow()
  })
  it('maps role denial to the review UI permission state', async () => {
    vi.mocked(fetch).mockResolvedValue(reply(null, 403))
    await expect(contributionReviewBackendAdapter.getNextTask([], new AbortController().signal)).rejects.toMatchObject({ name: 'ContributionReviewForbiddenError' })
  })
})
