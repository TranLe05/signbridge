import type { Object3D } from 'three'

import type {
  AvatarMappingReport,
  PoseFrame,
} from '../motion.types'

export interface AvatarLoadOptions {
  autoScale?: boolean
  targetHeight?: number
  yOffset?: number
}

export interface AvatarRetargeter {
  loadAvatar(
    scene: Object3D,
    options?: AvatarLoadOptions,
  ): AvatarMappingReport

  setVideoDimensions(
    width: number,
    height: number,
  ): void

  resetToRestPose(): void

  applyFrame(frame: PoseFrame): void

  readonly TUNING: Readonly<{
    handForwardBias: number
    torsoClearance: number
    fingerStrength: number
  }>
}

export function createAvatarRetargeter(
  three: typeof import('three'),
): AvatarRetargeter