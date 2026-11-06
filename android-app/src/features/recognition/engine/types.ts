// Contract RecognitionResult 1.0.0 (xem ai-pipeline/contract/recognition_result.schema.json). DRAFT, chờ Anh Thư + Duy review.
export type RecognitionState =
  | 'loading'
  | 'no_hand'
  | 'idle'
  | 'low_confidence'
  | 'unknown'
  | 'recognized'
  | 'model_error'

export interface TopKItem {
  signId: string
  signName: string
  confidence: number
}

export interface Prediction {
  predictionId: string
  state: RecognitionState
  signId: string | null
  signName: string | null
  confidence: number
  topK: TopKItem[]
  modelVersion: string
  preprocessingVersion: string
  timestamp: number
  textStandard: string | null
  textSimplified: string | null
}

export interface Point3 {
  x: number
  y: number
  z: number
}

export interface ModelMeta {
  modelVersion: string
  preprocessingVersion: string
  datasetVersion: string
  T: number
  dim: number
  /** SHA-256 của weights.bin do export-web ghi; FE từ chối model nếu không khớp. */
  weightsSha256?: string
  classes: string[]
  names: string[]
  layout: { mean: number; scale: number; coef: number; intercept: number }
  floats: number
  thresholds: {
    accept: number
    unknown: number
    smoothK: number
    window: number
    minFill: number
    stride: number
    noHandFrames: number
    idleMotion: number
  }
}
