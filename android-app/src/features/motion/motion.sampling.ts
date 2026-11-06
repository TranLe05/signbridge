import type { PoseData, PoseFrame, PoseLandmark } from './motion.types'

function blend(a: PoseLandmark[] | null | undefined, b: PoseLandmark[] | null | undefined, alpha: number) {
  // Missing tracking is kept missing. Never synthesize a hand from zeros.
  if (!a || !b || a.length !== b.length) return alpha < 0.5 ? a : b
  return a.map((point, i) => ({
    x: point.x + (b[i].x - point.x) * alpha,
    y: point.y + (b[i].y - point.y) * alpha,
    z: point.z + (b[i].z - point.z) * alpha,
    ...(point.v !== undefined && b[i].v !== undefined
      ? { v: point.v + (b[i].v! - point.v) * alpha } : {}),
  }))
}

/** Sample at display time, retaining the source clip's duration and order. */
export function samplePoseFrame(pose: PoseData, seconds: number): PoseFrame {
  const position = Math.min(pose.frames.length - 1, Math.max(0, seconds * pose.fps))
  const index = Math.floor(position)
  const a = pose.frames[index]
  const b = pose.frames[Math.min(index + 1, pose.frames.length - 1)]
  const alpha = position - index
  if (!alpha || a === b) return a
  return {
    ...a,
    t: seconds,
    body: blend(a.body, b.body, alpha)!,
    body_world: blend(a.body_world, b.body_world, alpha),
    left_hand: blend(a.left_hand, b.left_hand, alpha),
    right_hand: blend(a.right_hand, b.right_hand, alpha),
    left_hand_world: blend(a.left_hand_world, b.left_hand_world, alpha),
    right_hand_world: blend(a.right_hand_world, b.right_hand_world, alpha),
    // Matrices need quaternion decomposition; retain nearest source for now.
    head_matrix: alpha < 0.5 ? a.head_matrix : b.head_matrix,
  }
}
