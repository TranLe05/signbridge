
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import {
  Link,
  useNavigate,
  useSearchParams,
} from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import { LearningMedia } from '../components/LearningMedia'
import { AuthExpiredError } from '../../auth/auth.service'
import {
  submitLearningAnswer,
  submitLearningReview,
} from '../learning.api'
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

interface AnswerFeedback {
  selectedOptionId: string
  correct: boolean
  correctSignId: string
}

export function FlashcardPracticePage() {
  const [searchParams] = useSearchParams()
  const deckId = searchParams.get('deckId')?.trim() || ''

  return <PracticeLoader key={deckId} deckId={deckId} />
}

function PracticeLoader({ deckId }: { deckId: string }) {
  const navigate = useNavigate()
  const [state, setState] = useState<PracticeState>({
    status: 'loading',
  })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadPractice() {
      try {
        const data = await getLearningPractice(
          deckId,
          controller.signal,
        )

        if (!active) return

        setState({ status: 'ready', data })
      } catch (error) {
        if (!active) return

        if (error instanceof AuthExpiredError) {
          navigate('/login', { replace: true })
          return
        }

        if (error instanceof LearningUnavailableError) {
          setState({
            status: 'unavailable',
            message: error.message,
          })
          return
        }

        setState({
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Không tải được phiên ôn tập.',
        })
      }
    }

    void loadPractice()

    return () => {
      active = false
      controller.abort()
    }
  }, [deckId, attempt, navigate])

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
            <Link to="/flashcards">
              Quay lại chọn bộ thẻ
            </Link>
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
                setAttempt((value) => value + 1)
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
        <p role="status">
          Bộ thẻ này chưa có câu hỏi.
        </p>
        <Link to="/flashcards">
          Quay lại Flashcard
        </Link>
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
                (item) =>
                  item.questionId === answer.questionId,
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
  const navigate = useNavigate()

  const [mediaReady, setMediaReady] = useState(false)
  const [answerPending, setAnswerPending] = useState(false)
  const [reviewPending, setReviewPending] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [completed, setCompleted] = useState(false)
  const [feedback, setFeedback] =
    useState<AnswerFeedback | null>(null)
  const [answerError, setAnswerError] = useState('')
  const [reviewError, setReviewError] = useState('')

  const submittedRef = useRef(false)
  const completedRef = useRef(false)
  const reviewPendingRef = useRef(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
    }
  }, [])

  async function chooseAnswer(optionId: string) {
    if (
      !mediaReady ||
      submittedRef.current ||
      completedRef.current
    ) {
      return
    }

    const selectedOption = question.options.find(
      (option) => option.id === optionId,
    )

    if (!selectedOption) return

    submittedRef.current = true
    setSubmitted(true)
    setAnswerPending(true)
    setAnswerError('')

    try {
      const result = await submitLearningAnswer(
        question.signId,
        selectedOption.id,
      )

      if (!mountedRef.current) return

      if (result.correctSignId !== question.signId) {
        throw new Error(
          'Máy chủ trả về ký hiệu không khớp câu hỏi.',
        )
      }

      setFeedback({
        selectedOptionId: optionId,
        correct: result.correct,
        correctSignId: result.correctSignId,
      })
    } catch (error) {
      if (!mountedRef.current) return

      if (error instanceof AuthExpiredError) {
        navigate('/login', { replace: true })
        return
      }

      setAnswerError(
        error instanceof Error
          ? error.message
          : 'Không xác nhận được kết quả từ máy chủ.',
      )
    } finally {
      if (mountedRef.current) {
        setAnswerPending(false)
      }
    }
  }

  async function finishQuestion(remembered: boolean) {
    if (
      !feedback ||
      completedRef.current ||
      reviewPendingRef.current
    ) {
      return
    }

    // Khóa ngay lập tức, kể cả khi React chưa render lại.
    reviewPendingRef.current = true
    setReviewPending(true)
    setReviewError('')

    try {
      const result = await submitLearningReview(
        question.signId,
        remembered,
      )

      if (!mountedRef.current) return

      if (
        result.signId !== question.signId ||
        result.remembered !== remembered
      ) {
        throw new Error(
          'Máy chủ xác nhận trạng thái nhớ không hợp lệ.',
        )
      }

      completedRef.current = true
      setCompleted(true)

      // Chỉ ghi nhận hoàn thành sau khi BE đã lưu review.
      onComplete({
        questionId: question.id,
        selectedOptionId: feedback.selectedOptionId,
        correct: feedback.correct,
        remembered: result.remembered,
      })
    } catch (error) {
      if (!mountedRef.current) return

      if (error instanceof AuthExpiredError) {
        navigate('/login', { replace: true })
        return
      }

      setReviewError(
        error instanceof Error
          ? error.message
          : 'Không lưu được trạng thái ghi nhớ.',
      )
    } finally {
      reviewPendingRef.current = false

      if (mountedRef.current) {
        setReviewPending(false)
      }
    }
  }

  const correctOption = feedback
    ? question.options.find(
        (option) => option.id === feedback.correctSignId,
      )
    : null

  return (
    <>
      <LearningMedia
        key={question.id}
        question={question}
        onReadyChange={setMediaReady}
      />

      <section className="flashcard-question">
        <h2>{question.prompt}</h2>

        {!mediaReady && !feedback && !answerPending && (
          <p role="status">
            Cần tải được nội dung hướng dẫn trước khi chọn đáp án.
          </p>
        )}

        <div className="learning-options">
          {question.options.map((option) => (
            <button
              key={option.id}
              className={`learning-option ${
                feedback?.selectedOptionId === option.id
                  ? 'is-selected'
                  : ''
              }`}
              type="button"
              disabled={
                !mediaReady ||
                submitted ||
                answerPending
              }
              aria-pressed={
                feedback?.selectedOptionId === option.id
              }
              onClick={() => {
                void chooseAnswer(option.id)
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>

      {answerPending && (
        <p role="status">
          Đang gửi đáp án để máy chủ chấm điểm…
        </p>
      )}

      {answerError && (
        <section className="learning-feedback">
          <p className="field-error" role="alert">
            {answerError}
          </p>
          <p>
            Chưa xác nhận được đáp án đã được lưu hay chưa.
            Để tránh ghi trùng, hãy quay lại Flashcard và
            bắt đầu phiên mới.
          </p>
          <Link to="/flashcards">
            Quay về Flashcard
          </Link>
        </section>
      )}

      {feedback && (
        <section className="flashcard-answer">
          <div
            className="learning-feedback"
            role="status"
            aria-live="polite"
          >
            <strong>
              {feedback.correct
                ? 'Chính xác!'
                : 'Chưa chính xác.'}
            </strong>

            <p>
              Đáp án đúng:{' '}
              {correctOption?.label ?? 'Không xác định'}
            </p>
          </div>

          <div className="flashcard-memory">
            <h3>Bạn có nhớ ký hiệu này không?</h3>

            {reviewError && (
              <p className="field-error" role="alert">
                {reviewError}
                {' '}Bạn có thể chọn lại Nhớ hoặc Không nhớ.
              </p>
            )}

            {reviewPending && (
              <p role="status">
                Đang lưu trạng thái ghi nhớ…
              </p>
            )}

            <div className="flashcard-memory-grid">
              <button
                className="flashcard-memory-button flashcard-memory-button--forgot"
                type="button"
                disabled={
                  reviewPending ||
                  completed
                }
                onClick={() => {
                  void finishQuestion(false)
                }}
              >
                Không nhớ
              </button>

              <button
                className="flashcard-memory-button"
                type="button"
                disabled={
                  reviewPending ||
                  completed
                }
                onClick={() => {
                  void finishQuestion(true)
                }}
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
