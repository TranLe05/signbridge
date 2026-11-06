import type { RecognitionResult } from './recognition.adapter'

export interface RecognitionFeedbackSubmission {
  readonly clientRequestId: string
  readonly resultId: string
  readonly isCorrect: boolean
  readonly correctedLabel: string | null
  readonly label: string
  readonly confidence: number | null
  // Registry AI -> catalog chưa được bàn giao; không suy UUID từ nhãn hoặc class ID.
  readonly predictedSignId: null
  readonly modelVersion: string | null
  readonly preprocessingVersion: string | null
}

export interface RecognitionFeedbackReceipt {
  id: string
  resultId: string
  createdAt?: string
}

export interface RecognitionFeedbackAdapter {
  /**
   * Giao diện nội bộ FE, không phải schema HTTP của BE.
   *
   * Adapter phải:
   * - Gửi phản hồi thật, kiểm tra quyền ở máy chủ.
   * - Ánh xạ correctedLabel theo contract BE.
   * - Không tạo phản hồi trùng khi thử lại cùng clientRequestId.
   * - Chỉ trả receipt sau khi máy chủ xác nhận.
   * - Hỗ trợ AbortSignal.
   */
  submitIdempotently(
    submission: RecognitionFeedbackSubmission,
    signal: AbortSignal,
  ): Promise<RecognitionFeedbackReceipt>
}

let feedbackAdapter: RecognitionFeedbackAdapter | null = null

export function configureRecognitionFeedbackAdapter(
  adapter: RecognitionFeedbackAdapter | null,
): void {
  feedbackAdapter = adapter
}

export function getRecognitionFeedbackAdapter():
  | RecognitionFeedbackAdapter
  | null {
  return feedbackAdapter
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isReceipt(
  value: unknown,
): value is RecognitionFeedbackReceipt {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.trim().length > 0 &&
    typeof value.resultId === 'string' &&
    value.resultId.trim().length > 0 &&
    (value.createdAt === undefined ||
      (typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt))))
  )
}

export async function submitRecognitionFeedback(
  adapter: RecognitionFeedbackAdapter,
  submission: RecognitionFeedbackSubmission,
  signal: AbortSignal,
): Promise<RecognitionFeedbackReceipt> {
  if (signal.aborted) {
    throw new DOMException('Request aborted', 'AbortError')
  }

  validateFeedbackSubmission(submission)

  const receipt: unknown = await adapter.submitIdempotently(
    submission,
    signal,
  )

  if (signal.aborted) {
    throw new DOMException('Request aborted', 'AbortError')
  }

  if (
    !isReceipt(receipt) ||
    receipt.resultId !== submission.resultId
  ) {
    throw new Error('Phản hồi xác nhận từ máy chủ không hợp lệ.')
  }

  return { ...receipt }
}
function hasText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && Array.from(value).length <= max
}

export function validateFeedbackSubmission(value: RecognitionFeedbackSubmission): void {
  if (!hasText(value.clientRequestId, 100) || !hasText(value.resultId, 100) ||
    !hasText(value.label, 150) || typeof value.isCorrect !== 'boolean' ||
    value.predictedSignId !== null ||
    !(value.confidence === null || (typeof value.confidence === 'number' && Number.isFinite(value.confidence) && value.confidence >= 0 && value.confidence <= 1)) ||
    !(value.modelVersion === null || hasText(value.modelVersion, 50)) ||
    !(value.preprocessingVersion === null || hasText(value.preprocessingVersion, 50)) ||
    (value.isCorrect ? value.correctedLabel !== null : !hasText(value.correctedLabel, 150))) {
    throw new Error('Thông tin phản hồi chưa hợp lệ. Nhãn sửa tối đa 150 ký tự; vui lòng kiểm tra lại.')
  }
}

export function makeRecognitionFeedbackSubmission(
  result: RecognitionResult, clientRequestId: string, isCorrect: boolean, correctedLabel: string | null,
): RecognitionFeedbackSubmission {
  const submission: RecognitionFeedbackSubmission = {
    clientRequestId,
    resultId: result.resultId ?? '',
    label: result.signName?.trim() ?? '',
    confidence: result.confidence,
    predictedSignId: null,
    modelVersion: result.modelVersion || null,
    preprocessingVersion: result.preprocessingVersion || null,
    isCorrect,
    correctedLabel: isCorrect ? null : correctedLabel?.trim() || null,
  }
  validateFeedbackSubmission(submission)
  return Object.freeze(submission)
}
