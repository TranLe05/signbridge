import type { SequenceClipReference } from '../text-to-sign/sequence-playback.adapter'
import type { PoseData } from './motion.types'

export async function prepareSequencePoses(
  clips: readonly SequenceClipReference[], signal: AbortSignal,
  resolve: (clip: SequenceClipReference, signal: AbortSignal) => Promise<string>,
  load: (url: string, signal: AbortSignal) => Promise<PoseData>,
): Promise<PoseData[]> {
  signal.throwIfAborted()
  const controller = new AbortController()
  const requestSignal = AbortSignal.any([signal, controller.signal])
  const urls = new Map<string, Promise<string>>()
  const poses = new Map<string, Promise<PoseData>>()
  const result: PoseData[] = new Array(clips.length)
  let cursor = 0
  try {
    await Promise.all(Array.from({ length: Math.min(3, clips.length) }, async () => {
      while (cursor < clips.length) {
        requestSignal.throwIfAborted()
        const index = cursor++
        const clip = clips[index]
        const key = `${clip.signId}:${clip.motionId}`
        let resource = urls.get(key)
        if (!resource) { resource = resolve(clip, requestSignal); urls.set(key, resource) }
        const url = await resource
        requestSignal.throwIfAborted()
        if (!url.trim()) throw new Error('Chuyển động chưa có địa chỉ tài nguyên.')
        let pose = poses.get(url)
        if (!pose) { pose = load(url, requestSignal); poses.set(url, pose) }
        result[index] = await pose
      }
    }))
    requestSignal.throwIfAborted()
    return result
  } catch (error) { controller.abort(); throw error }
}

/** One owned preparation at a time, released with its parent flow. No global unbounded asset cache. */
export function createSequenceResourceCache<T>(load: (clips: readonly SequenceClipReference[], signal: AbortSignal) => Promise<T>) {
  let warm: { key: string; signal: AbortSignal; promise: Promise<T> } | null = null
  const keyOf = (clips: readonly SequenceClipReference[]) => JSON.stringify(clips)
  return {
    async preload(clips: readonly SequenceClipReference[], signal: AbortSignal): Promise<void> {
      signal.throwIfAborted()
      const key = keyOf(clips)
      if (warm?.key === key && !warm.signal.aborted) { await warm.promise; return }
      const entry = { key, signal, promise: load(clips, signal) }
      warm = entry
      const clear = () => { if (warm === entry) warm = null }
      signal.addEventListener('abort', clear, { once: true })
      try { await entry.promise; signal.throwIfAborted() }
      catch (error) { clear(); throw error }
      finally { if (warm !== entry) signal.removeEventListener('abort', clear) }
    },
    async get(clips: readonly SequenceClipReference[], signal: AbortSignal): Promise<T> {
      signal.throwIfAborted()
      const value = warm?.key === keyOf(clips) && !warm.signal.aborted ? await warm.promise : await load(clips, signal)
      signal.throwIfAborted()
      return value
    },
  }
}
