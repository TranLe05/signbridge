import { isCatalogVideo } from '../dictionary/catalog-video.service'
import type {
  LearningOverview,
  LearningPractice,
} from './learning.type'

export interface LearningAdapter {
  getOverview(signal: AbortSignal): Promise<LearningOverview>

  getPractice?(
    deckId: string,
    signal: AbortSignal,
  ): Promise<LearningPractice>
}

export class LearningUnavailableError extends Error {
  constructor(message = 'Nội dung ôn tập đang được cập nhật.') {
    super(message)
    this.name = 'LearningUnavailableError'
  }
}

let learningAdapter: LearningAdapter | null = null

export function configureLearningAdapter(
  adapter: LearningAdapter | null,
): void {
  learningAdapter = adapter
}

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) {
    throw new DOMException('Đã hủy yêu cầu.', 'AbortError')
  }
}

export async function getLearningOverview(
  signal: AbortSignal,
): Promise<LearningOverview> {
  throwIfAborted(signal)

  const adapter = learningAdapter

  if (!adapter) {
    throw new LearningUnavailableError()
  }

  const result = await adapter.getOverview(signal)
  throwIfAborted(signal)

  return result
}

export async function getLearningPractice(
  deckId: string,
  signal: AbortSignal,
): Promise<LearningPractice> {
  throwIfAborted(signal)

  const normalizedDeckId = deckId.trim()

  if (!normalizedDeckId) {
    throw new LearningUnavailableError(
      'Vui lòng chọn bộ thẻ trước khi luyện tập.',
    )
  }

  const adapter = learningAdapter

  if (!adapter?.getPractice) {
    throw new LearningUnavailableError(
      'Bộ thẻ này chưa sẵn sàng để luyện tập.',
    )
  }

  const practice = await adapter.getPractice(
    normalizedDeckId,
    signal,
  )

  throwIfAborted(signal)

  if (
    !practice ||
    typeof practice.id !== 'string' ||
    !practice.id.trim() ||
    practice.deckId !== normalizedDeckId ||
    typeof practice.deckTitle !== 'string' ||
    !Array.isArray(practice.questions)
  ) {
    throw new Error('Dữ liệu phiên ôn tập không hợp lệ.')
  }

  const questionIds = new Set<string>()

  for (const question of practice.questions) {
    if (
      !question ||
      typeof question.id !== 'string' ||
      !question.id.trim() ||
      questionIds.has(question.id) ||
      typeof question.signId !== 'string' ||
      !question.signId.trim() ||
      typeof question.prompt !== 'string' ||
      !question.prompt.trim() ||
      !Array.isArray(question.motions) ||
      (question.video !== null && (!isCatalogVideo(question.video) || question.video.signId !== question.signId)) ||
      !Array.isArray(question.options) ||
      question.options.length !== 2
    ) {
      throw new Error('Dữ liệu câu hỏi ôn tập không hợp lệ.')
    }

    questionIds.add(question.id)

    const [first, second] = question.options

    if (
      !first ||
      !second ||
      typeof first.id !== 'string' ||
      !first.id.trim() ||
      typeof second.id !== 'string' ||
      !second.id.trim() ||
      first.id === second.id ||
      typeof first.label !== 'string' ||
      !first.label.trim() ||
      typeof second.label !== 'string' ||
      !second.label.trim()
    ) {
      throw new Error('Mỗi câu hỏi cần hai lựa chọn khác nhau.')
    }

    const firstLabel = first.label
      .normalize('NFC')
      .trim()
      .toLocaleLowerCase('vi')

    const secondLabel = second.label
      .normalize('NFC')
      .trim()
      .toLocaleLowerCase('vi')

    if (firstLabel === secondLabel) {
      throw new Error('Hai lựa chọn không được trùng nội dung.')
    }

    if (
      question.motions.some(
        (motion) =>
          !motion || motion.signId !== question.signId,
      )
    ) {
      throw new Error(
        'Chuyển động không khớp với ký hiệu của câu hỏi.',
      )
    }
  }

  return practice
}