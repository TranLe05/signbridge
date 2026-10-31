import { useState } from 'react'
import { Check, RotateCcw } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import type {
  LearningAnswer,
  LearningPractice,
  LearningSessionResult,
} from '../learning.type'

import '../flashcards.css'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isLearningAnswer(value: unknown): value is LearningAnswer {
  return (
    isRecord(value) &&
    typeof value.questionId === 'string' &&
    value.questionId.trim().length > 0 &&
    typeof value.selectedOptionId === 'string' &&
    value.selectedOptionId.trim().length > 0 &&
    typeof value.correct === 'boolean' &&
    typeof value.remembered === 'boolean'
  )
}

function readResult(state: unknown): LearningSessionResult | null {
  if (!isRecord(state) || !isRecord(state.result)) {
    return null
  }

  const result = state.result

  if (
    typeof result.sessionId !== 'string' ||
    !result.sessionId.trim() ||
    typeof result.deckId !== 'string' ||
    !result.deckId.trim() ||
    typeof result.deckTitle !== 'string' ||
    typeof result.completedAt !== 'string' ||
    !Number.isFinite(Date.parse(result.completedAt)) ||
    !Array.isArray(result.answers) ||
    result.answers.length === 0 ||
    !result.answers.every(isLearningAnswer)
  ) {
    return null
  }

  const questionIds = new Set(
    result.answers.map((answer) => answer.questionId),
  )

  if (questionIds.size !== result.answers.length) {
    return null
  }

  return {
    sessionId: result.sessionId,
    deckId: result.deckId,
    deckTitle: result.deckTitle,
    completedAt: result.completedAt,
    answers: result.answers,
  }
}

interface SessionCompleteProps {
  practice: LearningPractice
  answers: LearningAnswer[]
}

export function FlashcardSessionComplete({
  practice,
  answers,
}: SessionCompleteProps) {
  const navigate = useNavigate()

  const [result] = useState<LearningSessionResult>(() => ({
    sessionId: practice.id,
    deckId: practice.deckId,
    deckTitle: practice.deckTitle,
    completedAt: new Date().toISOString(),
    answers: answers.map((answer) => ({ ...answer })),
  }))

  return (
    <section className="learning-feedback">
      <h2>Đã kết thúc phiên ôn tập</h2>
      <p role="status">Bạn đã ôn {result.answers.length} thẻ.</p>
      <p>Đáp án và trạng thái ghi nhớ của từng thẻ đã được lưu vào tài khoản.</p>

      <button
        className="flashcard-primary-action"
        type="button"
        onClick={() =>
          navigate('/flashcards/result', {
            replace: true,
            state: { result },
          })
        }
      >
        Xem kết quả
      </button>
    </section>
  )
}

export function FlashcardResultPage() {
  const navigate = useNavigate()
  const location = useLocation()

  const result = readResult(location.state)

  if (!result) {
    return (
      <AppScreen
        activeNavigation="flashcards"
        showNavigation={false}
      >
        <div className="flashcard-result-page">
          <header className="flashcard-result-header">
            <h1>Chưa có kết quả phiên ôn tập</h1>
            <p>
              Hoàn thành một phiên ôn tập để xem kết quả tại đây.
            </p>
          </header>

          <div className="flashcard-result-actions">
            <button
              className="flashcard-result-secondary"
              type="button"
              onClick={() =>
                navigate('/flashcards', { replace: true })
              }
            >
              Về Flashcard
            </button>
          </div>
        </div>
      </AppScreen>
    )
  }

  const total = result.answers.length
  const correct = result.answers.filter(
    (answer) => answer.correct,
  ).length
  const remembered = result.answers.filter(
    (answer) => answer.remembered,
  ).length

  const stats = [
    { label: 'Đúng', value: correct },
    { label: 'Sai', value: total - correct },
    { label: 'Nhớ', value: remembered },
    { label: 'Không nhớ', value: total - remembered },
  ]

  const completedAt = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(result.completedAt))

  return (
    <AppScreen
      activeNavigation="flashcards"
      showNavigation={false}
    >
      <div className="flashcard-result-page">
        <div className="flashcard-result-icon" aria-hidden="true">
          <Check size={29} strokeWidth={2.5} />
        </div>

        <header className="flashcard-result-header">
          <h1>Hoàn thành phiên ôn tập!</h1>
          <p>{result.deckTitle.trim() || 'Phiên ôn tập'}</p>
          <p>{completedAt}</p>
        </header>

        <section
          className="flashcard-result-summary"
          aria-label="Tổng số thẻ đã ôn"
        >
          <strong>{total}</strong>
          <span>thẻ đã ôn</span>
        </section>

        <section
          className="flashcard-result-stats"
          style={{
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          }}
          aria-label="Kết quả phiên ôn tập"
        >
          {stats.map((stat) => (
            <article key={stat.label}>
              <strong>{stat.value}</strong>
              <span>{stat.label}</span>
            </article>
          ))}
        </section>

        <p className="learning-feedback">
          Đáp án và trạng thái ghi nhớ của từng thẻ đã được lưu vào tài khoản.
        </p>

        <div className="flashcard-result-actions">
          <button
            className="flashcard-result-primary"
            type="button"
            onClick={() =>
              navigate(
                `/flashcards/practice?deckId=${encodeURIComponent(
                  result.deckId,
                )}`,
                { replace: true },
              )
            }
          >
            <RotateCcw size={17} aria-hidden="true" />
            <span>Ôn lại bộ thẻ</span>
          </button>

          <button
            className="flashcard-result-secondary"
            type="button"
            onClick={() =>
              navigate('/flashcards', { replace: true })
            }
          >
            Về Flashcard
          </button>
        </div>
      </div>
    </AppScreen>
  )
}