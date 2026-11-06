import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SignModel } from './engine/model'
import type { RecognitionSnapshot } from './recognition.adapter'
const h = vi.hoisted(() => ({ create: vi.fn(), resolve: vi.fn(), load: vi.fn() }))
vi.mock('@mediapipe/tasks-vision', () => ({ FilesetResolver: { forVisionTasks: h.resolve }, HolisticLandmarker: { createFromOptions: h.create } }))
vi.mock('./engine/model', () => ({ loadModel: h.load }))
let pending: Map<number, FrameRequestCallback>
let nextId: number
let clock: number
const pose = Array.from({ length: 33 }, (_, i) => ({ x: 0.2 + i * 0.01, y: 0.3, z: 0 }))
const hand = (offset: number) => Array.from({ length: 21 }, (_, i) => ({ x: 0.3 + offset + i * 0.01, y: 0.5, z: 0.01 }))
const fakeModel = (): SignModel => ({
  meta: { modelVersion: 'test', preprocessingVersion: 'pp1', datasetVersion: 'test', T: 2, dim: 450, classes: ['S0'], names: ['Học'], layout: { mean: 0, scale: 0, coef: 0, intercept: 0 }, floats: 0,
    thresholds: { accept: 0.5, unknown: 0.15, smoothK: 1, window: 4, minFill: 2, stride: 1, noHandFrames: 2, idleMotion: 0.000001 } },
  predictProba: vi.fn(() => Float64Array.from([0.99])),
})
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); pending = new Map(); nextId = 0; clock = 0
  vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 })
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { pending.set(++nextId, callback); return nextId })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => pending.delete(id))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  h.load.mockResolvedValue(fakeModel()); h.resolve.mockResolvedValue({})
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
function frame(video: { currentTime: number }) {
  const [id, callback] = pending.entries().next().value!
  pending.delete(id); clock += 400; video.currentTime += 1 / 30; callback(clock)
}
describe('live recognition plumbing', () => {
  it('reads raw video frames, reports tracking and does not invent a new accepted ID on heartbeats', async () => {
    let count = 0
    const task = { close: vi.fn(), detectForVideo: vi.fn(() => ({ poseLandmarks: [pose], leftHandLandmarks: [hand(count++ * 0.02)], rightHandLandmarks: [] })) }
    h.create.mockResolvedValue(task)
    const { onDeviceRecognitionAdapter } = await import('./recognition.on-device.adapter')
    const video = { readyState: 2, paused: false, ended: false, currentTime: 0, style: { transform: 'scaleX(-1)' } }
    const updates: RecognitionSnapshot[] = []
    const error = vi.fn(); const controller = new AbortController()
    const session = await onDeviceRecognitionAdapter.start(video as unknown as HTMLVideoElement, { signal: controller.signal, onUpdate: value => updates.push(value), onError: error })
    for (let i = 0; i < 8; i++) frame(video)
    expect(task.detectForVideo).toHaveBeenCalledTimes(8)
    expect(task.detectForVideo).toHaveBeenCalledWith(video, expect.any(Number))
    const accepted = updates.filter(row => row.state === 'recognized')
    expect(accepted.length).toBeGreaterThan(0)
    expect(new Set(accepted.map(row => row.result?.resultId)).size).toBe(1)
    expect(new Set(accepted.map(row => row.timestamp)).size).toBe(1)
    expect(accepted[0].result?.signName).toBe('Học')
    expect(updates.at(-1)?.diagnostics).toMatchObject({ poseDetected: true, leftHandDetected: true, rightHandDetected: false })
    expect(updates.at(-1)!.diagnostics!.framesProcessed).toBeGreaterThanOrEqual(6)
    controller.abort(); session.dispose()
    expect(task.close).toHaveBeenCalledTimes(1)
    expect(pending.size).toBe(0)
    expect(error).not.toHaveBeenCalled()
  })
  it('keeps reporting real processed frames when no hand is detected', async () => {
    h.create.mockResolvedValue({ close: vi.fn(), detectForVideo: () => ({ poseLandmarks: [], leftHandLandmarks: [], rightHandLandmarks: [] }) })
    const { onDeviceRecognitionAdapter } = await import('./recognition.on-device.adapter')
    const video = { readyState: 2, paused: false, ended: false, currentTime: 0 }
    const updates: RecognitionSnapshot[] = []
    const session = await onDeviceRecognitionAdapter.start(video as HTMLVideoElement, { signal: new AbortController().signal, onUpdate: value => updates.push(value), onError: vi.fn() })
    for (let i = 0; i < 8; i++) frame(video)
    expect(updates.at(-1)?.state).toBe('no_hand')
    expect(updates.at(-1)?.result).toBeNull()
    expect(updates.at(-1)?.diagnostics).toMatchObject({ framesProcessed: 8, poseDetected: false, leftHandDetected: false, rightHandDetected: false })
    session.dispose()
  })
  it('closes a tracker that finishes loading after camera cancellation', async () => {
    let finish!: (value: { close: ReturnType<typeof vi.fn> }) => void
    h.create.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const { onDeviceRecognitionAdapter } = await import('./recognition.on-device.adapter')
    const controller = new AbortController()
    const opening = onDeviceRecognitionAdapter.start({} as HTMLVideoElement, { signal: controller.signal, onUpdate: vi.fn(), onError: vi.fn() })
    await vi.waitFor(() => expect(h.create).toHaveBeenCalled())
    controller.abort(); const close = vi.fn(); finish({ close })
    await expect(opening).rejects.toMatchObject({ name: 'AbortError' })
    expect(close).toHaveBeenCalledTimes(1)
    expect(pending.size).toBe(0)
  })
})
