import { describe, expect, it, vi } from 'vitest'
import { startWhenCameraReady } from './camera-readiness'
class Video extends EventTarget {
  readyState = 0
  paused = true
  ended = false
}
describe('automatic recognition start', () => {
  it('waits for playing frames and starts once, not again after manual stop', () => {
    const video = new Video()
    const start = vi.fn()
    const close = startWhenCameraReady(video as unknown as HTMLVideoElement, start)
    video.dispatchEvent(new Event('canplay'))
    expect(start).not.toHaveBeenCalled()
    video.readyState = 2
    video.dispatchEvent(new Event('loadeddata'))
    expect(start).not.toHaveBeenCalled()
    video.paused = false
    video.dispatchEvent(new Event('playing'))
    video.dispatchEvent(new Event('canplay'))
    expect(start).toHaveBeenCalledTimes(1)
    close()
    video.dispatchEvent(new Event('playing'))
    expect(start).toHaveBeenCalledTimes(1)
  })
  it('starts an already-ready stream and ignores late readiness after leaving', () => {
    const ready = Object.assign(new Video(), { readyState: 2, paused: false })
    const start = vi.fn()
    startWhenCameraReady(ready as unknown as HTMLVideoElement, start)()
    expect(start).toHaveBeenCalledTimes(1)
    const pending = new Video()
    const later = vi.fn()
    const close = startWhenCameraReady(pending as unknown as HTMLVideoElement, later)
    close()
    pending.readyState = 2; pending.paused = false
    pending.dispatchEvent(new Event('playing'))
    expect(later).not.toHaveBeenCalled()
  })
})
