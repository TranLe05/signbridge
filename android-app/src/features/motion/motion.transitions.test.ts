import { describe, expect, it } from 'vitest'
import { prepareSmoothMotionClips } from './motion.transitions'
import type { PoseData, PoseFrame } from './motion.types'
import type { SequenceClipReference } from '../text-to-sign/sequence-playback.adapter'

const points = (y: number) => Array.from({ length: 33 }, () => ({ x: 0.5, y, z: 0 }))
const makePose = (word: string, y: number): PoseData => {
  const frames: PoseFrame[] = [
    { t: 0, body: points(y) },
    { t: 1 / 30, body: points(y + 0.1) },
  ]
  return { word, fps: 30, video_width: 1280, video_height: 720, n_frames: 2, frames }
}
const clip = (tokenIndex: number, id: string): SequenceClipReference => ({
  tokenIndex, motionIndex: 0, motionId: id, signId: id, caption: id,
})

describe('adjacent motion transitions', () => {
  it('adds transition frames to the preceding clip and preserves clip indices', () => {
    const one = makePose('tôi', 0.2), two = makePose('đi', 0.6)
    const smooth = prepareSmoothMotionClips([clip(0, 'a'), clip(1, 'b')], [one, two])
    expect(smooth).toHaveLength(2)
    expect(smooth[0].frames.length).toBeGreaterThan(one.frames.length)
    expect(smooth[1]).toBe(two)
    expect(one.frames).toHaveLength(2)
    expect(smooth[0].frames.at(-1)?.body[0].y).toBeGreaterThan(one.frames[1].body[0].y)
    expect(smooth[0].frames.at(-1)?.body[0].y).toBeLessThan(two.frames[0].body[0].y)
  })

  it('does not interpolate across a video-only or missing token', () => {
    const one = makePose('tôi', 0.2), two = makePose('trường', 0.6)
    const smooth = prepareSmoothMotionClips([clip(0, 'a'), clip(2, 'b')], [one, two])
    expect(smooth).toEqual([one, two])
  })

  it('does not alter an isolated sign or two motions for one token', () => {
    const one = makePose('tôi', 0.2), two = makePose('tôi-variant', 0.6)
    expect(prepareSmoothMotionClips([clip(0, 'a')], [one])).toEqual([one])
    expect(prepareSmoothMotionClips([clip(0, 'a'), clip(0, 'b')], [one, two])).toEqual([one, two])
  })

  it('rejects incomplete internal sequence mapping rather than silently skipping', () => {
    expect(() => prepareSmoothMotionClips([clip(0, 'a')], [])).toThrow()
  })
})
