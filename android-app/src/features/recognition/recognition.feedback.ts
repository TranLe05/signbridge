export interface RecognitionFeedbackSubmission {
  readonly clientRequestId: string
  readonly resultId: string
  readonly isCorrect: boolean
  readonly correctedLabel: string | null
}

export interface RecognitionFeedbackReceipt {
  id: string
  resultId: string
  createdAt: string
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
    typeof value.createdAt === 'string' &&
    Number.isFinite(Date.parse(value.createdAt))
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

  if (
    !submission.clientRequestId.trim() ||
    !submission.resultId.trim() ||
    typeof submission.isCorrect !== 'boolean' ||
    (
      submission.isCorrect &&
      submission.correctedLabel !== null
    ) ||
    (
      !submission.isCorrect &&
      !submission.correctedLabel?.trim()
    )
  ) {
    throw new Error('Thông tin phản hồi không hợp lệ.')
  }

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