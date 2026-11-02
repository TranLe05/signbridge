import { describe, expect, it, vi } from 'vitest'
import { createSequenceResourceCache, prepareSequencePoses } from './sequence-resources'
import type { PoseData } from './motion.types'
import type { SequenceClipReference } from '../text-to-sign/sequence-playback.adapter'
const clip = (id: string, index = 0): SequenceClipReference => ({ tokenIndex: index, motionIndex: 0, motionId: id, signId: id, caption: id })
const pose = (word: string): PoseData => ({ word, fps: 2, video_width: 100, video_height: 100, n_frames: 1, frames: [{ t: 0, body: [], left_hand: [], right_hand: [] }] })
it('prepares at most three motions concurrently and retains order despite completion order', async () => {
  let active = 0, maximum = 0
  const values = await prepareSequencePoses(['a', 'b', 'c', 'd'].map(clip), new AbortController().signal, async value => value.motionId, async url => {
    maximum = Math.max(maximum, ++active)
    await new Promise(resolve => setTimeout(resolve, url === 'a' ? 8 : 1)); active--; return pose(url)
  })
  expect(values.map(value => value.word)).toEqual(['a', 'b', 'c', 'd']); expect(maximum).toBe(3)
})
it('deduplicates resolve/pose requests while preserving repeated occurrences', async () => {
  const resolve = vi.fn(async () => 'shared'), load = vi.fn(async () => pose('a'))
  const values = await prepareSequencePoses([clip('a'), clip('a', 1), clip('b', 2)], new AbortController().signal, resolve, load)
  expect(resolve).toHaveBeenCalledTimes(2); expect(load).toHaveBeenCalledTimes(1); expect(values).toHaveLength(3)
})
it('aborts sibling preparation if one asset fails and refuses a partial sequence', async () => {
  let sibling: AbortSignal | undefined
  const resolve = async (value: SequenceClipReference, signal: AbortSignal) => {
    if (value.motionId === 'bad') throw new Error('invalid')
    sibling = signal
    return new Promise<string>((_, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true }))
  }
  await expect(prepareSequencePoses([clip('ok'), clip('bad')], new AbortController().signal, resolve, async url => pose(url))).rejects.toThrow('invalid')
  expect(sibling?.aborted).toBe(true)
})
it('does not start an already aborted request', async () => {
  const owner = new AbortController(); owner.abort(); const resolve = vi.fn()
  await expect(prepareSequencePoses([clip('a')], owner.signal, resolve, vi.fn())).rejects.toMatchObject({ name: 'AbortError' })
  expect(resolve).not.toHaveBeenCalled()
})
describe('single flow resource ownership', () => {
  it('shares in-flight background preparation with playback', async () => {
    const load = vi.fn(async () => { await new Promise(resolve => setTimeout(resolve, 5)); return 'ready' })
    const cache = createSequenceResourceCache(load), owner = new AbortController()
    const warming = cache.preload([clip('a')], owner.signal)
    await expect(cache.get([clip('a')], new AbortController().signal)).resolves.toBe('ready'); await warming
    expect(load).toHaveBeenCalledTimes(1)
  })
  it('discards failed warmups so retry can recover', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('ready'), cache = createSequenceResourceCache(load)
    await expect(cache.preload([clip('a')], new AbortController().signal)).rejects.toThrow('offline')
    await expect(cache.get([clip('a')], new AbortController().signal)).resolves.toBe('ready')
  })
  it('cannot reuse assets from an aborted flow/session', async () => {
    const load = vi.fn(async () => 'ready'), cache = createSequenceResourceCache(load), owner = new AbortController()
    await cache.preload([clip('a')], owner.signal); owner.abort(); await cache.get([clip('a')], new AbortController().signal)
    expect(load).toHaveBeenCalledTimes(2)
  })
  it('cannot return another sentence resources or a result to an aborted viewer', async () => {
    const load = vi.fn(async (clips: readonly SequenceClipReference[]) => clips[0].motionId), cache = createSequenceResourceCache(load)
    await cache.preload([clip('a')], new AbortController().signal)
    await expect(cache.get([clip('b')], new AbortController().signal)).resolves.toBe('b')
    const viewer = new AbortController(); viewer.abort()
    await expect(cache.get([clip('a')], viewer.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })
})
