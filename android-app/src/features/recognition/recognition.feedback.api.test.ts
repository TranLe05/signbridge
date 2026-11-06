import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthExpiredError, ensureAuthSession, recoverAuthSessionAfter401 } from '../auth/auth.service'
import { parseRecognitionSnapshot, type RecognitionResult } from './recognition.adapter'
import { makeRecognitionFeedbackSubmission, submitRecognitionFeedback, type RecognitionFeedbackSubmission } from './recognition.feedback'
import { FeedbackHttpError, recognitionFeedbackBackendAdapter as adapter } from './recognition.feedback.api'

vi.mock('../auth/auth.service', () => ({ AuthExpiredError: class AuthExpiredError extends Error {}, ensureAuthSession: vi.fn(), recoverAuthSessionAfter401: vi.fn() }))
const result: RecognitionResult = { resultId: 'prediction-1', signId: null, signName: 'Bạn', confidence: .8, topK: [], rawTokens: ['Bạn'], textStandard: 'Bạn.', textSimplified: null, normalization: 'available', modelVersion: 'model-1', preprocessingVersion: 'pp1' }
const session = { accessToken: 'test-old', refreshToken: 'test-refresh', tokenType: 'Bearer', expiresIn: 1800, expiresAt: 123456,
  user: { id: 'user-1', email: 'user@example.com', emailVerified: true, displayName: 'An', authProvider: 'password', createdAt: '2026-01-01T00:00:00Z' } }
const id = '10000000-0000-4000-8000-000000000001'
const receipt = { id, predictionId: 'prediction-1', isCorrect: true, created: true }
const response = (status = 201, value: unknown = receipt) => new Response(JSON.stringify({ data: value }), { status })
let fetchMock: ReturnType<typeof vi.fn>
const signal = () => new AbortController().signal
const make = () => makeRecognitionFeedbackSubmission(result, 'client-request-1', true, null)
beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv('VITE_API_BASE_URL', 'https://api.test.invalid/api/v1/')
  fetchMock = vi.fn().mockResolvedValue(response()); vi.stubGlobal('fetch', fetchMock)
  vi.mocked(ensureAuthSession).mockResolvedValue(session)
  vi.mocked(recoverAuthSessionAfter401).mockResolvedValue({ ...session, accessToken: 'test-renewed' })
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers() })

describe('Prediction to feedback payload', () => {
  it('preserves actual label/confidence/versions from parsed snapshot', () => {
    const snapshot = parseRecognitionSnapshot({ state: 'recognized', timestamp: '2026-11-01T08:00:00Z', result })
    const submission = makeRecognitionFeedbackSubmission(snapshot.result!, 'client-1', false, ' Bàn ')
    expect(submission).toMatchObject({ resultId: 'prediction-1', label: 'Bạn', confidence: .8, modelVersion: 'model-1', preprocessingVersion: 'pp1', isCorrect: false, correctedLabel: 'Bàn', predictedSignId: null })
    expect(Object.isFrozen(submission)).toBe(true)
  })
  it.each(['AI_CLASS_1', '10000000-0000-4000-8000-000000000002'])('does not guess a catalog mapping from source signId %s', signId => {
    expect(makeRecognitionFeedbackSubmission({ ...result, signId }, 'client-1', true, null).predictedSignId).toBeNull()
  })
  it('keeps missing metadata/confidence null rather than fabricating defaults', () => {
    expect(makeRecognitionFeedbackSubmission({ ...result, modelVersion: undefined, preprocessingVersion: undefined, confidence: null }, 'client-1', true, 'ignored')).toMatchObject({ modelVersion: null, preprocessingVersion: null, confidence: null, correctedLabel: null })
  })
  it.each([
    { ...result, resultId: null }, { ...result, resultId: 'x'.repeat(101) }, { ...result, signName: ' ' },
    { ...result, signName: 'x'.repeat(151) }, { ...result, confidence: 1.1 }, { ...result, modelVersion: 'x'.repeat(51) },
  ])('rejects unrepresentable prediction before sending', value => {
    expect(() => makeRecognitionFeedbackSubmission(value, 'client-1', true, null)).toThrow()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('requires a correction only for wrong results and enforces its code-point limit', () => {
    expect(() => makeRecognitionFeedbackSubmission(result, 'client-1', false, ' ')).toThrow()
    expect(() => makeRecognitionFeedbackSubmission(result, 'client-1', false, 'x'.repeat(151))).toThrow()
    expect(makeRecognitionFeedbackSubmission(result, 'client-1', false, '😀'.repeat(150)).correctedLabel).toHaveLength(300)
  })
})

describe('Feedback backend adapter', () => {
  it('POSTs the exact contract and accepts 201 without inventing createdAt', async () => {
    await expect(submitRecognitionFeedback(adapter, make(), signal())).resolves.toEqual({ id, resultId: 'prediction-1' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.test.invalid/api/v1/recognition/feedback')
    expect(init).toMatchObject({ method: 'POST', cache: 'no-store', headers: { Authorization: 'Bearer test-old' } })
    expect(JSON.parse(init.body)).toEqual({ predictionId: 'prediction-1', predictedSignId: null, label: 'Bạn', confidence: .8, isCorrect: true, correctedLabel: null, modelVersion: 'model-1', preprocessingVersion: 'pp1' })
  })
  it('accepts the 200 upsert acknowledgment on retry', async () => {
    fetchMock.mockResolvedValue(response(200, { ...receipt, created: false }))
    await expect(submitRecognitionFeedback(adapter, make(), signal())).resolves.toEqual({ id, resultId: 'prediction-1' })
  })
  it('does not auto-replay network loss; manual retry retains the exact prediction and body', async () => {
    const submission = make()
    fetchMock.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(response(200, { ...receipt, created: false }))
    await expect(submitRecognitionFeedback(adapter, submission, signal())).rejects.toThrow('Chưa xác nhận')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await expect(submitRecognitionFeedback(adapter, submission, signal())).resolves.toEqual({ id, resultId: 'prediction-1' })
    expect(fetchMock.mock.calls[0][1].body).toBe(fetchMock.mock.calls[1][1].body)
  })
  it('refreshes after a rejected 401 once, with unchanged body', async () => {
    fetchMock.mockResolvedValueOnce(response(401)).mockResolvedValueOnce(response())
    await expect(submitRecognitionFeedback(adapter, make(), signal())).resolves.toHaveProperty('id', id)
    expect(fetchMock.mock.calls[0][1].body).toBe(fetchMock.mock.calls[1][1].body)
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer test-renewed')
  })
  it('does not retry for a newly signed-in account during refresh', async () => {
    fetchMock.mockResolvedValue(response(401))
    vi.mocked(recoverAuthSessionAfter401).mockResolvedValue({ ...session, user: { ...session.user, id: 'user-2' } })
    await expect(submitRecognitionFeedback(adapter, make(), signal())).rejects.toBeInstanceOf(AuthExpiredError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('binds manual retry to the original attempt owner', async () => {
    const submission = make(); fetchMock.mockRejectedValue(new TypeError('offline'))
    await expect(submitRecognitionFeedback(adapter, submission, signal())).rejects.toThrow()
    vi.mocked(ensureAuthSession).mockResolvedValue({ ...session, user: { ...session.user, id: 'user-2' } })
    await expect(submitRecognitionFeedback(adapter, submission, signal())).rejects.toBeInstanceOf(AuthExpiredError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('stops on a second 401', async () => {
    fetchMock.mockResolvedValue(response(401))
    await expect(submitRecognitionFeedback(adapter, make(), signal())).rejects.toBeInstanceOf(AuthExpiredError)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it.each([403, 404, 409, 422, 429, 500, 202])('does not claim acknowledgment for HTTP %i', async status => {
    fetchMock.mockResolvedValue(response(status))
    await expect(submitRecognitionFeedback(adapter, make(), signal())).rejects.toBeInstanceOf(FeedbackHttpError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it.each([
    null, { ...receipt, id: 'invalid' }, { ...receipt, predictionId: 'wrong-id' },
    { ...receipt, isCorrect: false }, { ...receipt, created: 'yes' },
  ])('rejects mismatched receipt', async value => {
    fetchMock.mockResolvedValue(response(200, value))
    await expect(submitRecognitionFeedback(adapter, make(), signal())).rejects.toThrow('xác nhận')
  })
  it('rejects a forged catalog ID before HTTP', async () => {
    await expect(submitRecognitionFeedback(adapter, { ...make(), predictedSignId: 'AI_CLASS_1' } as unknown as RecognitionFeedbackSubmission, signal())).rejects.toThrow()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('does not fetch after abort', async () => {
    const controller = new AbortController(); controller.abort()
    await expect(submitRecognitionFeedback(adapter, make(), controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('times out without automatic retry', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true })
    }))
    const pending = expect(submitRecognitionFeedback(adapter, make(), signal())).rejects.toThrow('quá lâu')
    await vi.advanceTimersByTimeAsync(15_000); await pending
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
