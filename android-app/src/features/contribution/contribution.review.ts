export interface ContributionReviewTask {
  id: string
  contributionId: string
  meaning: string
  videoUrl: string
}

export interface ContributionReviewSubmission {
  readonly clientRequestId: string
  readonly taskId: string
  readonly qualityRating: number
  readonly meaningCorrect: boolean
  readonly proposedMeaning: string | null
}

export interface ContributionReviewReceipt {
  id: string
  taskId: string
  createdAt: string
}

export interface ContributionReviewAdapter {
  /**
   * Chỉ trả task mà tài khoản hiện tại được phép đánh giá.
   * Việc kiểm tra quyền và consent phải được thực hiện ở BE.
   *
   * null nghĩa là máy chủ xác nhận không còn task phù hợp.
   */
  getNextTask(
    excludedTaskIds: readonly string[],
    signal: AbortSignal,
  ): Promise<ContributionReviewTask | null>

  /**
   * Phải gửi thật và bảo đảm cùng clientRequestId
   * không tạo thêm đánh giá khi thử lại.
   *
   * Đây là giao diện nội bộ FE, không phải schema API BE.
   */
  submitIdempotently(
    submission: ContributionReviewSubmission,
    signal: AbortSignal,
  ): Promise<ContributionReviewReceipt>
}

export class ContributionReviewUnavailableError extends Error {
  constructor() {
    super('Chức năng đánh giá video hiện chưa sẵn sàng.')
    this.name = 'ContributionReviewUnavailableError'
  }
}

export class ContributionReviewForbiddenError extends Error {
  constructor() {
    super('Tài khoản hiện tại chưa có quyền đánh giá video.')
    this.name = 'ContributionReviewForbiddenError'
  }
}

let reviewAdapter: ContributionReviewAdapter | null = null

export function configureContributionReviewAdapter(
  adapter: ContributionReviewAdapter | null,
): void {
  reviewAdapter = adapter
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isVideoUrl(value: unknown): value is string {
  if (!isNonEmptyString(value)) return false

  try {
    const url = new URL(value)

    if (url.username || url.password) return false

    if (url.protocol === 'https:') return true

    return (
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    )
  } catch {
    return false
  }
}

function isTask(value: unknown): value is ContributionReviewTask {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.contributionId) &&
    isNonEmptyString(value.meaning) &&
    isVideoUrl(value.videoUrl)
  )
}

function isReceipt(
  value: unknown,
): value is ContributionReviewReceipt {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.taskId) &&
    typeof value.createdAt === 'string' &&
    Number.isFinite(Date.parse(value.createdAt))
  )
}

function requireAdapter(): ContributionReviewAdapter {
  if (!reviewAdapter) {
    throw new ContributionReviewUnavailableError()
  }

  return reviewAdapter
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new DOMException('Request aborted', 'AbortError')
  }
}

export async function getNextContributionReview(
  excludedTaskIds: readonly string[],
  signal: AbortSignal,
): Promise<ContributionReviewTask | null> {
  throwIfAborted(signal)

  const adapter = requireAdapter()
  const task: unknown = await adapter.getNextTask(
    [...excludedTaskIds],
    signal,
  )

  throwIfAborted(signal)

  if (task === null) return null

  if (!isTask(task) || excludedTaskIds.includes(task.id)) {
    throw new Error('Dữ liệu video cần đánh giá không hợp lệ.')
  }

  return { ...task }
}

export async function submitContributionReview(
  submission: ContributionReviewSubmission,
  signal: AbortSignal,
): Promise<ContributionReviewReceipt> {
  throwIfAborted(signal)

  if (
    !submission.clientRequestId.trim() ||
    !submission.taskId.trim() ||
    !Number.isInteger(submission.qualityRating) ||
    submission.qualityRating < 1 ||
    submission.qualityRating > 5 ||
    typeof submission.meaningCorrect !== 'boolean' ||
    (
      !submission.meaningCorrect &&
      !submission.proposedMeaning?.trim()
    ) ||
    (
      submission.meaningCorrect &&
      submission.proposedMeaning !== null
    )
  ) {
    throw new Error('Thông tin đánh giá không hợp lệ.')
  }

  const adapter = requireAdapter()
  const receipt: unknown = await adapter.submitIdempotently(
    submission,
    signal,
  )

  throwIfAborted(signal)

  if (!isReceipt(receipt) || receipt.taskId !== submission.taskId) {
    throw new Error('Phản hồi đánh giá không hợp lệ.')
  }

  return { ...receipt }
}