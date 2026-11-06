import type { SequenceMediaStep } from './sequence-media.service'
import type { SequenceClipReference } from './sequence-playback.adapter'

export function buildPreparedAvatarClips(steps: readonly SequenceMediaStep[]): SequenceClipReference[] {
  return steps.filter(step => step.motions.length || step.video).flatMap((step, tokenIndex) => {
    const motion = step.motions[0]
    return motion ? [{ tokenIndex, motionIndex: 0, motionId: motion.id, signId: motion.signId, caption: step.token }] : []
  })
}
