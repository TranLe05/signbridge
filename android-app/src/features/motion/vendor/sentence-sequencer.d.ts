import type { PoseData } from '../motion.types'

export interface SentenceSequenceOptions {
  transitionMs?: number
  targetFps?: number
  trimRest?: boolean
  holdMs?: number
}

/** Original engine supplied by Bảo Trân; sequence includes interpolated boundary frames. */
export function buildSentenceFrames(
  signs: readonly PoseData[],
  options?: SentenceSequenceOptions,
): PoseData
