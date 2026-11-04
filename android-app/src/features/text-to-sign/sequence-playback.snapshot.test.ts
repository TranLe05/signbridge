import { describe, expect, it } from 'vitest'
import { parseSequencePlaybackSnapshot } from './sequence-playback.adapter'
describe('real renderer snapshot contract', () => {
  it.each([0, 1, 2])('accepts a real per-clip ending at index %s only in stopAfterClip mode', clipIndex => {
    const value = { state: 'ended', clipIndex, speed: 1 }
    expect(parseSequencePlaybackSnapshot(value, 3, { stopAfterClip: true })).toEqual(value)
    if (clipIndex < 2) expect(() => parseSequencePlaybackSnapshot(value, 3)).toThrow('Trạng thái phát avatar không hợp lệ.')
    else expect(parseSequencePlaybackSnapshot(value, 3)).toEqual(value)
  })
  it.each([-1, 3, NaN, 0.5])('still rejects out-of-range or non-integer clip indices: %s', clipIndex => {
    expect(() => parseSequencePlaybackSnapshot({ state: 'ended', clipIndex, speed: 1 }, 3, { stopAfterClip: true })).toThrow()
  })
  it.each([0.5, 1, 1.5])('accepts supported speed %s in every playback state', speed => {
    for (const state of ['ready', 'playing', 'paused', 'ended']) expect(parseSequencePlaybackSnapshot({ state, clipIndex: 0, speed }, 3, { stopAfterClip: true }).speed).toBe(speed)
  })
  it('does not weaken validation of malformed states or unsupported speed values', () => {
    for (const value of [null, { state: 'finished', clipIndex: 0, speed: 1 }, { state: 'ended', clipIndex: 0, speed: 2 }]) expect(() => parseSequencePlaybackSnapshot(value, 3, { stopAfterClip: true })).toThrow()
  })
})
