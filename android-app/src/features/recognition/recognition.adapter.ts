export type RecognitionRuntimeState =
  | 'idle'
  | 'no_hand'
  | 'processing'
  | 'low_confidence'
  | 'unknown'
  | 'recognized'
  | 'model_error'

export type RecognitionNormalizationState =
  | 'available'
  | 'unavailable'
  | 'failed'

export interface RecognitionCandidate {
  signId: string | null
  signName: string
  confidence: number | null
}

export interface RecognitionResult {
  // Có thể null nếu nguồn nhận diện chưa cung cấp mã kết quả.
  resultId: string | null

  signId: string | null
  signName: string | null

  modelVersion?: string | null
  preprocessingVersion?: string | null

  // Giá trị 0..1 từ nguồn nhận diện, không tự tính trong UI.
  confidence: number | null

  topK: RecognitionCandidate[]
  rawTokens: string[]

  textStandard: string | null
  textSimplified: string | null
  normalization: RecognitionNormalizationState
}

export interface RecognitionDiagnostics {
  framesProcessed: number
  poseDetected: boolean
  leftHandDetected: boolean
  rightHandDetected: boolean
}

export interface RecognitionSnapshot {
  diagnostics?: RecognitionDiagnostics
  state: RecognitionRuntimeState
  timestamp: string
  result: RecognitionResult | null
}

export interface RecognitionSession {
  /**
   * Dừng vòng xử lý và giải phóng tài nguyên của adapter.
   * Gọi nhiều lần vẫn phải an toàn.
   *
   * Camera do màn camera quản lý; adapter không tự tắt
   * stream camera được truyền vào.
   */
  dispose(): void
}

export interface RecognitionStartOptions {
  signal: AbortSignal
  onUpdate(snapshot: RecognitionSnapshot): void
  onError(error: unknown): void
}

export interface RecognitionAdapter {
  readonly processingMode?: 'on_device' | 'server'
  /**
   * Đây là giao diện nội bộ FE, không phải schema API BE.
   *
   * Adapter của model chịu trách nhiệm:
   * - Đọc hình ảnh từ video đã sẵn sàng.
   * - Chuẩn hóa output thành RecognitionSnapshot.
   * - Xác định trạng thái/confidence theo model thực.
   * - Dừng và giải phóng tài nguyên khi signal bị hủy,
   *   kể cả khi start chưa hoàn tất.
   * - Không phát callback sau khi session bị dispose.
   */
  start(
    video: HTMLVideoElement,
    options: RecognitionStartOptions,
  ): Promise<RecognitionSession>
}

export class RecognitionDataError extends Error {
  constructor() {
    super('Dữ liệu nhận diện không hợp lệ.')
    this.name = 'RecognitionDataError'
  }
}

let recognitionAdapter: RecognitionAdapter | null = null

export function configureRecognitionAdapter(
  adapter: RecognitionAdapter | null,
): void {
  recognitionAdapter = adapter
}

export function getRecognitionAdapter(): RecognitionAdapter | null {
  return recognitionAdapter
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isNonEmptyString(value)
}

function isConfidence(value: unknown): value is number | null {
  return (
    value === null ||
    (
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= 1
    )
  )
}

function isRuntimeState(
  value: unknown,
): value is RecognitionRuntimeState {
  return (
    value === 'idle' ||
    value === 'no_hand' ||
    value === 'processing' ||
    value === 'low_confidence' ||
    value === 'unknown' ||
    value === 'recognized' ||
    value === 'model_error'
  )
}

function isNormalizationState(
  value: unknown,
): value is RecognitionNormalizationState {
  return (
    value === 'available' ||
    value === 'unavailable' ||
    value === 'failed'
  )
}

function isCandidate(value: unknown): value is RecognitionCandidate {
  return (
    isRecord(value) &&
    isNullableString(value.signId) &&
    isNonEmptyString(value.signName) &&
    isConfidence(value.confidence)
  )
}

function isResult(value: unknown): value is RecognitionResult {
  return (
    isRecord(value) &&
    isNullableString(value.resultId) &&
    isNullableString(value.signId) &&
    isNullableString(value.signName) &&
    isConfidence(value.confidence) &&
    Array.isArray(value.topK) &&
    value.topK.every(isCandidate) &&
    Array.isArray(value.rawTokens) &&
    value.rawTokens.every(isNonEmptyString) &&
    isNullableString(value.textStandard) &&
    isNullableString(value.textSimplified) &&
    isNormalizationState(value.normalization)
  )
}

function isDiagnostics(value: unknown): value is RecognitionDiagnostics {
  return isRecord(value)
    && typeof value.framesProcessed === 'number'
    && Number.isSafeInteger(value.framesProcessed) && value.framesProcessed >= 0
    && typeof value.poseDetected === 'boolean'
    && typeof value.leftHandDetected === 'boolean'
    && typeof value.rightHandDetected === 'boolean'
}

/**
 * Kiểm tra dữ liệu trước khi UI hiển thị.
 * Không thêm nhãn, confidence hay nội dung thay thế giả.
 */
export function parseRecognitionSnapshot(
  value: unknown,
): RecognitionSnapshot {
  if (
    !isRecord(value) ||
    !isRuntimeState(value.state) ||
    typeof value.timestamp !== 'string' ||
    !Number.isFinite(Date.parse(value.timestamp))
  ) {
    throw new RecognitionDataError()
  }

  const diagnostics = value.diagnostics
  if (diagnostics !== undefined && !isDiagnostics(diagnostics)) throw new RecognitionDataError()
  const result = value.result

  if (result !== null && !isResult(result)) {
    throw new RecognitionDataError()
  }

  // Chỉ trạng thái recognized mới được coi là nhận diện thành công.
  if (
    value.state === 'recognized' &&
    (!result || !isNonEmptyString(result.signName))
  ) {
    throw new RecognitionDataError()
  }

  // Không mang kết quả cũ sang trạng thái chưa có kết quả.
  if (
    (
      value.state === 'idle' ||
      value.state === 'no_hand' ||
      value.state === 'processing' ||
      value.state === 'model_error'
    ) &&
    result !== null
  ) {
    throw new RecognitionDataError()
  }

  return {
    ...(diagnostics ? { diagnostics: { ...diagnostics } } : {}),
    state: value.state,
    timestamp: value.timestamp,
    result: result
      ? {
          ...result,
          topK: result.topK.map((candidate) => ({ ...candidate })),
          rawTokens: [...result.rawTokens],
        }
      : null,
  }
}
