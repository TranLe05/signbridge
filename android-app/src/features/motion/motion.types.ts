export interface PoseLandmark {
  x: number
  y: number
  z: number
  v?: number
}

export interface PoseFrame {
  t: number
  body: PoseLandmark[]
  body_world?: PoseLandmark[] | null
  right_hand?: PoseLandmark[] | null
  left_hand?: PoseLandmark[] | null
  right_hand_world?: PoseLandmark[] | null
  left_hand_world?: PoseLandmark[] | null
  head_matrix?: number[] | null
}

export interface PoseData {
  word: string
  fps: number
  video_width: number
  video_height: number
  n_frames: number
  entry_pose?: PoseFrame | null
  exit_pose?: PoseFrame | null
  frames: PoseFrame[]
}

export interface AvatarMappingReport {
  mappedCount: number
  totalMapped: number
  missingBones: string[]
}