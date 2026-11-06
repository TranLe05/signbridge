import { describe, expect, it } from 'vitest'
import { samplePoseFrame } from './motion.sampling'
import type { PoseData } from './motion.types'

const pose: PoseData = { word: 'test', fps: 10, n_frames: 2, video_width: 640, video_height: 480,
  frames: [{ t: 0, body: [{ x: 0, y: 0, z: 0 }], left_hand: null },
    { t: 0.1, body: [{ x: 1, y: 2, z: 4 }], left_hand: [{ x: 1, y: 1, z: 1 }] }] }

describe('sampling motion at render time', () => {
  it('interpolates between source frames without changing their timing or data', () => {
    const before = structuredClone(pose)
    expect(samplePoseFrame(pose, 0.025).body[0]).toEqual({ x: 0.25, y: 0.5, z: 1 })
    expect(samplePoseFrame(pose, 0.075).body[0].x).toBeCloseTo(0.75)
    expect(pose).toEqual(before)
  })
  it('clamps seek/replay bounds and preserves exact frames', () => {
    expect(samplePoseFrame(pose, -1)).toBe(pose.frames[0])
    expect(samplePoseFrame(pose, 10)).toBe(pose.frames[1])
    expect(samplePoseFrame(pose, 0.1)).toBe(pose.frames[1])
  })
  it('keeps missing tracking rather than creating a false hand pose', () => {
    expect(samplePoseFrame(pose, 0.025).left_hand).toBeNull()
    expect(samplePoseFrame(pose, 0.075).left_hand).toEqual(pose.frames[1].left_hand)
  })
})
