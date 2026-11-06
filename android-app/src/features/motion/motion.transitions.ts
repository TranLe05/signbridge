import type { SequenceClipReference } from '../text-to-sign/sequence-playback.adapter'
import type { PoseData, PoseFrame } from './motion.types'
import { buildSentenceFrames } from './vendor/sentence-sequencer.js'

/**
 * Adds the motion team's 180ms boundary interpolation without altering the
 * playback contract: one clip index still corresponds to one requested sign.
 * Never bridge a missing/video-only token or two variants of the same token.
 * Keep the original pose arrays untouched for caching and repeated words.
 */
export function prepareSmoothMotionClips(
  clips: readonly SequenceClipReference[],
  poses: readonly PoseData[],
): PoseData[] {
  if (clips.length !== poses.length) {
    throw new Error('Số chuyển động không khớp chuỗi ký hiệu.')
  }

  return poses.map((pose, index) => {
    const nextPose = poses[index + 1]
    const currentClip = clips[index]
    const nextClip = clips[index + 1]
    if (
      !nextPose || !nextClip || !currentClip ||
      nextClip.tokenIndex !== currentClip.tokenIndex + 1 ||
      pose.frames.length < 2 || nextPose.frames.length < 2 ||
      pose.frames.at(-1)?.body?.length !== 33 ||
      nextPose.frames[0]?.body?.length !== 33
    ) {
      return pose
    }

    // Compose only the boundary. The original clip's duration remains under
    // its index, so seek/replay and stopAfterClip keep the right ownership.
    const last = pose.frames[pose.frames.length - 1]
    const first = nextPose.frames[0]
    const boundary = buildSentenceFrames([
      { ...pose, frames: [last], n_frames: 1 },
      { ...nextPose, frames: [first], n_frames: 1 },
    ], { transitionMs: 180, targetFps: pose.fps, trimRest: false })

    const frames: PoseFrame[] = [...pose.frames]
    const intermediates = boundary.frames.slice(1, -1)
    for (const frame of intermediates) {
      frames.push({
        ...frame,
        t: frames.length / pose.fps,
      })
    }
    return { ...pose, frames, n_frames: frames.length }
  })
}
