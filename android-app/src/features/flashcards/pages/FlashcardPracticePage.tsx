import { useEffect, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import { MotionPreview } from '../../dictionary/components/MotionPreview'
import {
  getLearningPractice,
  LearningUnavailableError,
} from '../learning.service'
import type {
  LearningAnswer,
  LearningPractice,
  LearningQuestion,
} from '../learning.type'
import { FlashcardSessionComplete } from './FlashcardResultPage'
import '../../dictionary/dictionary.css'
import '../../dictionary/sign-detail.css'
import '../flashcards.css'

type PracticeState =
  | { status: 'loading' }
  | { status: 'ready'; data: LearningPractice }
  | { status: 'unavailable'; message: string }
  | { status: 'error'; message: string }

export function FlashcardPracticePage() {
  const [searchParams] = useSearchParams()
  const deckId = searchParams.get('deckId')?.trim() || ''

  return <PracticeLoader key={deckId} deckId={deckId} />
}

function PracticeLoader({ deckId }: { deckId: string }) {
  const [state, setState] = useState<PracticeState>({
    status: 'loading',
  })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    setState({ status: 'loading' })

    async function loadPractice() {
      try {
        const data = await getLearningPractice(
          deckId,
          controller.signal,
        )

        if (active) {
          setState({ status: 'ready', data })
        }
      } catch (error) {
        if (!active) return

        if (error instanceof LearningUnavailableError) {
          setState({
            status: 'unavailable',
            message: error.message,
          })
        } else {
          setState({
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Không tải được phiên ôn tập.',
          })
        }
      }
    }

    void loadPractice()

    return () => {
      active = false
      controller.abort()
    }
  }, [deckId, attempt])

  return (
    <AppScreen
      activeNavigation="flashcards"
      showNavigation={false}
    >
      <div className="flashcard-practice-page">
        <header className="flashcard-practice-header">
          <Link
            className="flashcard-back-button"
            to="/flashcards"
            aria-label="Quay lại Flashcard"
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </Link>

          <h1>Ôn tập</h1>
        </header>

        {state.status === 'loading' && (
          <p role="status">Đang tải phiên ôn tập…</p>
        )}

        {state.status === 'unavailable' && (
          <section className="learning-feedback">
            <p role="status">{state.message}</p>
            <Link to="/flashcards">Quay lại chọn bộ thẻ</Link>
          </section>
        )}

        {state.status === 'error' && (
          <section className="learning-feedback">
            <p className="field-error" role="alert">
              {state.message}
            </p>

            <button
              className="catalog-button"
              type="button"
              onClick={() => {
                setState({ status: 'loading' })
                setAttempt((current) => current + 1)
              }}
            >
              Thử lại
            </button>
          </section>
        )}

        {state.status === 'ready' && (
          <PracticeSession
            key={state.data.id}
            practice={state.data}
          />
        )}
      </div>
    </AppScreen>
  )
}

function PracticeSession({
  practice,
}: {
  practice: LearningPractice
}) {
  const [answers, setAnswers] = useState<LearningAnswer[]>([])

  const total = practice.questions.length
  const completed = answers.length
  const question = practice.questions[completed]

  if (total === 0) {
    return (
      <section className="learning-feedback">
        <p role="status">Bộ thẻ này chưa có câu hỏi.</p>
        <Link to="/flashcards">Quay lại Flashcard</Link>
      </section>
    )
  }

  if (completed >= total) {
    return (
      <FlashcardSessionComplete
        practice={practice}
        answers={answers}
      />
    )
  }

  return (
    <>
      <p>{practice.deckTitle}</p>

      <p className="learning-question-count">
        Câu {completed + 1}/{total}
      </p>

      <div
        className="flashcard-session-progress"
        role="progressbar"
        aria-label="Số câu đã hoàn thành"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={completed}
      >
        <span
          style={{
            width: `${(completed / total) * 100}%`,
          }}
        />
      </div>

      <PracticeQuestion
        key={question.id}
        question={question}
        isLast={completed === total - 1}
        onComplete={(answer) => {
          setAnswers((current) => {
            if (
              current.some(
                (item) => item.questionId === answer.questionId,
              )
            ) {
              return current
            }

            return [...current, answer]
          })
        }}
      />
    </>
  )
}

interface PracticeQuestionProps {
  question: LearningQuestion
  isLast: boolean
  onComplete: (answer: LearningAnswer) => void
}

function PracticeQuestion({
  question,
  isLast,
  onComplete,
}: PracticeQuestionProps) {
  const [motionReady, setMotionReady] = useState(false)
  const [selectedOptionId, setSelectedOptionId] = useState<
    string | null
  >(null)

  const answeredRef = useRef(false)
  const completedRef = useRef(false)

  const hasAnswered = selectedOptionId !== null
  const isCorrect = selectedOptionId === question.correctOptionId

  const correctOption = question.options.find(
    (option) => option.id === question.correctOptionId,
  )

  function chooseAnswer(optionId: string) {
    if (!motionReady || answeredRef.current) return

    answeredRef.current = true
    setSelectedOptionId(optionId)
  }

  function finishQuestion(remembered: boolean) {
    if (
      selectedOptionId === null ||
      completedRef.current
    ) {
      return
    }

    completedRef.current = true

    onComplete({
      questionId: question.id,
      selectedOptionId,
      correct: isCorrect,
      remembered,
    })
  }

  return (
    <>
      <MotionPreview
        motions={question.motions}
        onReadyChange={setMotionReady}
      />

      <section className="flashcard-question">
        <h2>{question.prompt}</h2>

        {!motionReady && !hasAnswered && (
          <p role="status">
            Cần tải được chuyển động trước khi chọn đáp án.
          </p>
        )}

        <div className="learning-options">
          {question.options.map((option) => (
            <button
              key={option.id}
              className={`learning-option ${
                selectedOptionId === option.id
                  ? 'is-selected'
                  : ''
              }`}
              type="button"
              disabled={!motionReady || hasAnswered}
              aria-pressed={selectedOptionId === option.id}
              onClick={() => chooseAnswer(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>

      {hasAnswered && (
        <section className="flashcard-answer">
          <div
            className="learning-feedback"
            role="status"
            aria-live="polite"
          >
            <strong>
              {isCorrect ? 'Chính xác!' : 'Chưa chính xác.'}
            </strong>

            <p>Đáp án đúng: {correctOption?.label}</p>
          </div>

          <div className="flashcard-memory">
            <h3>Bạn có nhớ ký hiệu này không?</h3>

            <div className="flashcard-memory-grid">
              <button
                className="flashcard-memory-button flashcard-memory-button--forgot"
                type="button"
                onClick={() => finishQuestion(false)}
              >
                Không nhớ
              </button>

              <button
                className="flashcard-memory-button"
                type="button"
                onClick={() => finishQuestion(true)}
              >
                Nhớ
              </button>
            </div>

            <p>
              {isLast
                ? 'Chọn để kết thúc phiên ôn tập.'
                : 'Chọn để chuyển sang câu tiếp theo.'}
            </p>
          </div>
        </section>
      )}
    </>
  )
}