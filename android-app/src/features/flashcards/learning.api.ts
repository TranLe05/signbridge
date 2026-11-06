import { isCatalogVideo, type CatalogVideo } from '../dictionary/catalog-video.service'
import {
  AuthExpiredError,
  ensureAuthSession,
  recoverAuthSessionAfter401,
} from '../auth/auth.service'
import type { CatalogMotion } from '../dictionary/catalog.type'

export interface ApiLearningOption {
  signId: string
  word: string
}

export interface ApiLearningQuestion {
  signId: string
  motion: CatalogMotion | null
  video?: CatalogVideo | null
  options: ApiLearningOption[]
}

export interface ApiLearningAnswer {
  correct: boolean
  correctSignId: string
  correctCount: number
  incorrectCount: number
}

export interface ApiLearningReview {
  signId: string
  remembered: boolean
  lastReviewedAt: string
}

export interface ApiLearningProgressItem {
  signId: string
  word: string
  correctCount: number
  incorrectCount: number
  remembered: boolean
  lastReviewedAt: string | null
}

export interface ApiLearningProgress {
  summary: {
    totalSigns: number
    studiedSigns: number
    rememberedSigns: number
    correctAnswers: number
    incorrectAnswers: number
  }
  items: ApiLearningProgressItem[]
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function hasString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isNonnegativeNumber(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0
  )
}

function isOption(
  value: unknown,
): value is ApiLearningOption {
  return (
    isRecord(value) &&
    hasString(value.signId) &&
    hasString(value.word)
  )
}

function isMotion(value: unknown): value is CatalogMotion {
  return (
    isRecord(value) &&
    hasString(value.id) &&
    hasString(value.signId) &&
    typeof value.region === 'string' &&
    hasString(value.skeletonVersion) &&
    hasString(value.motionVersion) &&
    hasString(value.assetUri) &&
    typeof value.clipName === 'string' &&
    isNonnegativeNumber(value.durationMs) &&
    typeof value.sampleRate === 'number' &&
    Number.isFinite(value.sampleRate) &&
    value.sampleRate > 0 &&
    (
      value.entryPoseKey === null ||
      typeof value.entryPoseKey === 'string'
    ) &&
    (
      value.exitPoseKey === null ||
      typeof value.exitPoseKey === 'string'
    ) &&
    typeof value.faceTrack === 'boolean' &&
    hasString(value.validationStatus)
  )
}

function isQuestion(
  value: unknown,
): value is ApiLearningQuestion {
  return (
    isRecord(value) &&
    hasString(value.signId) &&
    (value.motion === null || isMotion(value.motion)) &&
    (value.video == null || (isCatalogVideo(value.video) && value.video.signId === value.signId)) &&
    Array.isArray(value.options) &&
    value.options.length === 2 &&
    value.options.every(isOption) &&
    value.options[0].signId !== value.options[1].signId &&
    value.options.some(
      (option: ApiLearningOption) =>
        option.signId === value.signId,
    )
  )
}

function isAnswer(
  value: unknown,
): value is ApiLearningAnswer {
  return (
    isRecord(value) &&
    typeof value.correct === 'boolean' &&
    hasString(value.correctSignId) &&
    isNonnegativeNumber(value.correctCount) &&
    isNonnegativeNumber(value.incorrectCount)
  )
}

function isReview(
  value: unknown,
): value is ApiLearningReview {
  return (
    isRecord(value) &&
    hasString(value.signId) &&
    typeof value.remembered === 'boolean' &&
    hasString(value.lastReviewedAt)
  )
}

function isProgressItem(
  value: unknown,
): value is ApiLearningProgressItem {
  return (
    isRecord(value) &&
    hasString(value.signId) &&
    typeof value.word === 'string' &&
    isNonnegativeNumber(value.correctCount) &&
    isNonnegativeNumber(value.incorrectCount) &&
    typeof value.remembered === 'boolean' &&
    (
      value.lastReviewedAt === null ||
      (hasString(value.lastReviewedAt) && Number.isFinite(Date.parse(value.lastReviewedAt)))
    )
  )
}

function isProgress(
  value: unknown,
): value is ApiLearningProgress {
  if (!isRecord(value) || !isRecord(value.summary)) {
    return false
  }

  const summary = value.summary

  return (
    isNonnegativeNumber(summary.totalSigns) &&
    isNonnegativeNumber(summary.studiedSigns) &&
    isNonnegativeNumber(summary.rememberedSigns) &&
    isNonnegativeNumber(summary.correctAnswers) &&
    isNonnegativeNumber(summary.incorrectAnswers) &&
    summary.rememberedSigns <= summary.studiedSigns &&
    Array.isArray(value.items) &&
    value.items.every(isProgressItem) &&
    new Set(value.items.map(item => item.signId)).size === value.items.length
  )
}

interface LearningRequestOptions {
  method?: 'GET' | 'POST'
  body?: unknown
  signal?: AbortSignal
}

async function requestLearning<T>(
  path: string,
  validate: (value: unknown) => value is T,
  options: LearningRequestOptions = {},
): Promise<T> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL?.trim()

  if (!baseUrl) {
    throw new Error('Chưa cấu hình địa chỉ API.')
  }

  if (options.signal?.aborted) {
    throw new DOMException(
      'Đã hủy yêu cầu.',
      'AbortError',
    )
  }

  const method = options.method ?? 'GET'
  const url = `${baseUrl.replace(/\/+$/, '')}${path}`

  const controller = new AbortController()
  let timedOut = false

  const abort = () => controller.abort()

  options.signal?.addEventListener('abort', abort, {
    once: true,
  })

  if (options.signal?.aborted) {
    controller.abort()
  }

  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, 15_000)

  try {
    const session = await ensureAuthSession()

    if (controller.signal.aborted) {
      throw new DOMException(
        'Đã hủy yêu cầu.',
        'AbortError',
      )
    }

    async function sendRequest(
      tokenType: string,
      accessToken: string,
    ): Promise<Response> {
      return fetch(url, {
        method,
        headers: {
          Accept: 'application/json',
          Authorization: `${tokenType} ${accessToken}`,
          ...(options.body === undefined
            ? {}
            : { 'Content-Type': 'application/json' }),
        },
        body:
          options.body === undefined
            ? undefined
            : JSON.stringify(options.body),
        signal: controller.signal,
        cache: 'no-store',
      })
    }

    let response = await sendRequest(
      session.tokenType,
      session.accessToken,
    )

    if (response.status === 401) {
      // Không tự gửi lại POST: tránh ghi đáp án/đánh giá trùng.
      if (method !== 'GET') throw new AuthExpiredError()
      const renewed = await recoverAuthSessionAfter401(
        session.accessToken,
      )

      if (controller.signal.aborted) {
        throw new DOMException(
          'Đã hủy yêu cầu.',
          'AbortError',
        )
      }

      // GET chỉ thử lại một lần sau khi khôi phục phiên.
      response = await sendRequest(
        renewed.tokenType,
        renewed.accessToken,
      )

      if (response.status === 401) {
        throw new AuthExpiredError()
      }

    }

    if (response.status === 403) {
      const body = await response.json().catch(() => null)
      if (body?.error?.code === 'PRO_REQUIRED') throw new LearningProRequiredError()
      throw new Error(
        'Tài khoản không có quyền thực hiện thao tác này.',
      )
    }

    if (response.status === 429) {
      throw new Error(
        'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau.',
      )
    }

    if (!response.ok) {
      throw new Error(
        `Không tải được dữ liệu ôn tập (${response.status}).`,
      )
    }

    const raw: unknown = await response.json()

    if (!isRecord(raw) || !validate(raw.data)) {
      throw new Error(
        'Dữ liệu Learning từ máy chủ không hợp lệ.',
      )
    }

    return raw.data
  } catch (error) {
    if (options.signal?.aborted) {
      throw new DOMException(
        'Đã hủy yêu cầu.',
        'AbortError',
      )
    }

    if (timedOut) {
      throw new Error(
        'Máy chủ phản hồi quá lâu. Vui lòng thử lại.',
        { cause: error },
      )
    }

    if (error instanceof TypeError) {
      throw new Error(
        'Không kết nối được máy chủ. Kiểm tra mạng.',
        { cause: error },
      )
    }

    if (error instanceof SyntaxError) {
      throw new Error(
        'Máy chủ trả về dữ liệu JSON không hợp lệ.',
        { cause: error },
      )
    }

    throw error
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener(
      'abort',
      abort,
    )
  }
}

export function fetchLearningDeck(
  limit = 10,
  signal?: AbortSignal,
  category?: string,
): Promise<ApiLearningQuestion[]> {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50
  ) {
    throw new Error(
      'Số câu hỏi phải từ 1 đến 50.',
    )
  }

  return requestLearning(
    `/learning/deck?limit=${limit}${category ? `&category=${encodeURIComponent(category)}` : ''}`,
    (value): value is ApiLearningQuestion[] =>
      Array.isArray(value) &&
      value.every(isQuestion),
    { signal },
  )
}

export function submitLearningAnswer(
  signId: string,
  selectedSignId: string,
  signal?: AbortSignal,
): Promise<ApiLearningAnswer> {
  if (
    !hasString(signId) ||
    !hasString(selectedSignId)
  ) {
    throw new Error(
      'Thiếu thông tin câu trả lời.',
    )
  }

  return requestLearning(
    '/learning/answers',
    isAnswer,
    {
      method: 'POST',
      body: {
        signId,
        selectedSignId,
      },
      signal,
    },
  )
}

export function submitLearningReview(
  signId: string,
  remembered: boolean,
  signal?: AbortSignal,
): Promise<ApiLearningReview> {
  if (!hasString(signId)) {
    throw new Error(
      'Thiếu thông tin ký hiệu.',
    )
  }

  return requestLearning(
    '/learning/reviews',
    isReview,
    {
      method: 'POST',
      body: {
        signId,
        remembered,
      },
      signal,
    },
  )
}

export function fetchLearningProgress(
  limit = 100,
  signal?: AbortSignal,
): Promise<ApiLearningProgress> {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 500
  ) {
    throw new Error(
      'Giới hạn tiến độ phải từ 1 đến 500.',
    )
  }

  return requestLearning(
    `/learning/progress?limit=${limit}`,
    isProgress,
    { signal },
  )
}

export interface LearningTopic { slug: string; name: string; totalCards: number; canPractice: boolean }
export function fetchLearningTopics(signal?: AbortSignal): Promise<LearningTopic[]> {
  return requestLearning('/learning/topics', (value): value is LearningTopic[] =>
    Array.isArray(value) && value.every(item => isRecord(item) && hasString(item.slug)
      && hasString(item.name) && isNonnegativeNumber(item.totalCards) && typeof item.canPractice === 'boolean'), { signal })
}

export interface SentenceTopic { domain: string; topic: string; total: number }
export interface SentenceLesson { text: string; gloss: string | null; kind: string }
export function fetchSentenceTopics(signal: AbortSignal) {
  return requestLearning('/learning/sentence-topics', (value): value is SentenceTopic[] =>
    Array.isArray(value) && value.every(row => isRecord(row) && hasString(row.domain) && hasString(row.topic)
      && isNonnegativeNumber(row.total)), { signal })
}
export function fetchSentenceLessons(topic: SentenceTopic, page: number, signal: AbortSignal) {
  return requestLearning(`/learning/sentences?domain=${encodeURIComponent(topic.domain)}&topic=${encodeURIComponent(topic.topic)}&page=${page}`,
    (value): value is { total: number; page: number; pageSize: number; items: SentenceLesson[] } =>
      isRecord(value) && isNonnegativeNumber(value.total) && isNonnegativeNumber(value.page) && value.pageSize === 10
      && Array.isArray(value.items) && value.items.every(row => isRecord(row) && hasString(row.text)
        && hasString(row.kind) && (row.gloss === null || hasString(row.gloss))), { signal })
}

export class LearningProRequiredError extends Error {
  constructor() { super('Chủ đề này cần quyền Pro. Bạn có thể chọn chủ đề miễn phí hoặc xem gói sử dụng.'); this.name = 'LearningProRequiredError' }
}
