import {
  Check,
  ChevronLeft,
  Star,
  X,
} from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
} from 'react'
import { useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import {
  ContributionReviewForbiddenError,
  ContributionReviewUnavailableError,
  getNextContributionReview,
  submitContributionReview,
  type ContributionReviewReceipt,
  type ContributionReviewSubmission,
  type ContributionReviewTask,
} from '../contribution.review'

import '../contribution.css'

type MeaningReview = 'correct' | 'incorrect' | null
type SubmitState = 'idle' | 'sending' | 'failed'

type QueueState =
  | {
      key: string
      status: 'loading'
    }
  | {
      key: string
      status: 'ready'
      task: ContributionReviewTask
    }
  | {
      key: string
      status: 'empty'
    }
  | {
      key: string
      status: 'unavailable' | 'forbidden' | 'error'
      message: string
    }

interface QueueQuery {
  excludedTaskIds: string[]
  retry: number
}

export function ReviewContributionPage() {
  const navigate = useNavigate()

  const [query, setQuery] = useState<QueueQuery>({
    excludedTaskIds: [],
    retry: 0,
  })

  const [result, setResult] = useState<QueueState>({
    key: '',
    status: 'loading',
  })

  const requestKey = JSON.stringify(query)

  const current: QueueState =
    result.key === requestKey
      ? result
      : { key: requestKey, status: 'loading' }

  useEffect(() => {
    const controller = new AbortController()

    setResult({
      key: requestKey,
      status: 'loading',
    })

    async function loadTask() {
      try {
        const task = await getNextContributionReview(
          query.excludedTaskIds,
          controller.signal,
        )

        if (controller.signal.aborted) return

        if (!task) {
          setResult({
            key: requestKey,
            status: 'empty',
          })
          return
        }

        setResult({
          key: requestKey,
          status: 'ready',
          task,
        })
      } catch (error) {
        if (controller.signal.aborted) return

        if (error instanceof ContributionReviewUnavailableError) {
          setResult({
            key: requestKey,
            status: 'unavailable',
            message:
              'Chức năng đánh giá video hiện chưa sẵn sàng. ' +
              'Chưa thể tải video để bạn đánh giá.',
          })
          return
        }

        if (error instanceof ContributionReviewForbiddenError) {
          setResult({
            key: requestKey,
            status: 'forbidden',
            message: 'Tài khoản hiện tại chưa có quyền đánh giá video.',
          })
          return
        }

        setResult({
          key: requestKey,
          status: 'error',
          message: 'Không tải được video cần đánh giá. Vui lòng thử lại.',
        })
      }
    }

    void loadTask()

    return () => controller.abort()
  }, [query, requestKey])

  function retryLoading() {
    setQuery((previous) => ({
      ...previous,
      retry: previous.retry + 1,
    }))
  }

  function nextTask(taskId: string) {
    setQuery((previous) => {
      if (previous.excludedTaskIds.includes(taskId)) {
        return previous
      }

      return {
        excludedTaskIds: [...previous.excludedTaskIds, taskId],
        retry: 0,
      }
    })
  }

  return (
    <AppScreen activeNavigation="profile" showNavigation={false}>
      <div className="contribution-review-page">
        <header className="contribution-header">
          <button
            className="contribution-back"
            type="button"
            aria-label="Quay lại trang đóng góp"
            onClick={() => navigate('/contribute')}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Đánh giá video</h1>
        </header>

        {current.status === 'loading' && (
          <p role="status">Đang tải video cần đánh giá…</p>
        )}

        {(current.status === 'unavailable' ||
          current.status === 'forbidden' ||
          current.status === 'error') && (
          <section
            className="contribution-history-empty"
            style={{ marginTop: 18 }}
          >
            <p role={current.status === 'error' ? 'alert' : 'status'}>
              {current.message}
            </p>

            {current.status !== 'forbidden' && (
              <button
                className="contribution-secondary-button"
                type="button"
                onClick={retryLoading}
              >
                Thử lại
              </button>
            )}
          </section>
        )}

        {current.status === 'empty' && (
          <section
            className="contribution-history-empty"
            style={{ marginTop: 18 }}
          >
            <p>Hiện chưa có video phù hợp để bạn đánh giá.</p>

            <button
              className="contribution-secondary-button"
              type="button"
              onClick={retryLoading}
            >
              Kiểm tra lại
            </button>
          </section>
        )}

        {current.status === 'ready' && (
          <ReviewTaskForm
            key={`${current.task.id}:${requestKey}`}
            task={current.task}
            onNext={() => nextTask(current.task.id)}
            onReload={retryLoading}
          />
        )}
      </div>
    </AppScreen>
  )
}

function ReviewTaskForm({
  task,
  onNext,
  onReload,
}: {
  task: ContributionReviewTask
  onNext: () => void
  onReload: () => void
}) {
  const navigate = useNavigate()

  const [rating, setRating] = useState(0)
  const [meaningReview, setMeaningReview] =
    useState<MeaningReview>(null)
  const [proposedMeaning, setProposedMeaning] = useState('')
  const [watched, setWatched] = useState(false)
  const [videoError, setVideoError] = useState('')
  const [state, setState] = useState<SubmitState>('idle')
  const [error, setError] = useState('')
  const [receipt, setReceipt] =
    useState<ContributionReviewReceipt | null>(null)

  const controllerRef = useRef<AbortController | null>(null)
  const attemptRef = useRef<ContributionReviewSubmission | null>(null)

  const locked = state !== 'idle'

  const canSubmit =
    watched &&
    !videoError &&
    rating > 0 &&
    meaningReview !== null &&
    (
      meaningReview === 'correct' ||
      proposedMeaning.trim().length > 0
    )

  useEffect(() => {
    return () => {
      const controller = controllerRef.current
      controllerRef.current = null
      controller?.abort()
    }
  }, [])

  async function sendReview() {
    if (controllerRef.current || receipt) return
    if (!attemptRef.current && !canSubmit) return

    if (!attemptRef.current) {
      attemptRef.current = Object.freeze({
        clientRequestId: crypto.randomUUID(),
        taskId: task.id,
        qualityRating: rating,
        meaningCorrect: meaningReview === 'correct',
        proposedMeaning:
          meaningReview === 'incorrect'
            ? proposedMeaning.trim()
            : null,
      })
    }

    const submission = attemptRef.current
    const controller = new AbortController()

    controllerRef.current = controller
    setState('sending')
    setError('')

    const timeout = window.setTimeout(() => {
      controller.abort()
    }, 60_000)

    try {
      const result = await submitContributionReview(
        submission,
        controller.signal,
      )

      if (controllerRef.current !== controller) return

      setReceipt(result)
    } catch {
      if (controllerRef.current !== controller) return

      setState('failed')
      setError(
        'Chưa xác nhận được kết quả gửi đánh giá. ' +
          'Thử lại sẽ sử dụng cùng mã yêu cầu.',
      )
    } finally {
      window.clearTimeout(timeout)

      if (controllerRef.current === controller) {
        controllerRef.current = null
      }
    }
  }

  if (receipt) {
    return (
      <section className="contribution-review-success">
        <div
          className="contribution-review-success__icon"
          aria-hidden="true"
        >
          <Check size={26} strokeWidth={2.5} />
        </div>

        <h2>Đã tiếp nhận đánh giá</h2>

        <p>
          Máy chủ đã xác nhận nhận đánh giá của bạn.
          Kết quả kiểm định video được xử lý riêng.
        </p>

        <p style={{ overflowWrap: 'anywhere' }}>
          Mã đánh giá: {receipt.id}
        </p>

        <button
          className="contribution-primary-button"
          type="button"
          onClick={onNext}
        >
          Đánh giá video tiếp theo
        </button>

        <button
          className="contribution-secondary-button"
          type="button"
          onClick={() => navigate('/contribute')}
        >
          Kết thúc
        </button>
      </section>
    )
  }

  return (
    <>
      <section className="contribution-review-video">
        <span>VIDEO CẦN ĐÁNH GIÁ</span>

        <video
          src={task.videoUrl}
          controls
          playsInline
          preload="metadata"
          aria-label="Video cần đánh giá"
          onEnded={() => setWatched(true)}
          onError={() => {
            setWatched(false)
            setVideoError(
              'Không phát được video. Hãy tải lại hoặc bỏ qua.',
            )
          }}
          style={{
            display: 'block',
            width: '100%',
            maxHeight: 360,
            marginTop: 12,
            borderRadius: 10,
            background: '#111827',
          }}
        />
      </section>

      {videoError ? (
        <div>
          <p role="alert" style={{ color: '#b91c1c' }}>
            {videoError}
          </p>

          {!locked && (
            <button
              className="contribution-secondary-button"
              type="button"
              onClick={onReload}
            >
              Tải lại video
            </button>
          )}
        </div>
      ) : (
        <p className="contribution-record-note">
          {watched
            ? 'Bạn có thể gửi đánh giá sau khi hoàn tất các lựa chọn.'
            : 'Hãy xem hết video trước khi gửi đánh giá.'}
        </p>
      )}

      <section className="contribution-review-meaning">
        <span>Người đóng góp mô tả ký hiệu này là:</span>

        <strong style={{ overflowWrap: 'anywhere' }}>
          {task.meaning}
        </strong>
      </section>

      <section className="contribution-review-section">
        <h2>1. Chất lượng video thế nào?</h2>

        <div
          className="contribution-star-rating"
          role="group"
          aria-label="Đánh giá chất lượng video"
        >
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              disabled={locked}
              aria-label={`${value} sao`}
              aria-pressed={rating === value}
              onClick={() => setRating(value)}
            >
              <Star
                size={28}
                fill={rating >= value ? 'currentColor' : 'none'}
              />
            </button>
          ))}
        </div>

        <div className="contribution-rating-labels">
          <span>Rất kém</span>
          <span>Rất tốt</span>
        </div>
      </section>

      <section className="contribution-review-section">
        <h2 style={{ overflowWrap: 'anywhere' }}>
          2. Ký hiệu có đúng nghĩa “{task.meaning}” không?
        </h2>

        <div
          className="contribution-review-choice"
          role="group"
          aria-label="Đánh giá nghĩa của ký hiệu"
        >
          <button
            className={`contribution-review-choice__correct ${
              meaningReview === 'correct' ? 'is-selected' : ''
            }`}
            type="button"
            disabled={locked}
            aria-pressed={meaningReview === 'correct'}
            onClick={() => setMeaningReview('correct')}
          >
            <Check size={18} />
            <span>Đúng</span>
          </button>

          <button
            className={`contribution-review-choice__incorrect ${
              meaningReview === 'incorrect' ? 'is-selected' : ''
            }`}
            type="button"
            disabled={locked}
            aria-pressed={meaningReview === 'incorrect'}
            onClick={() => setMeaningReview('incorrect')}
          >
            <X size={18} />
            <span>Không đúng</span>
          </button>
        </div>

        {meaningReview === 'incorrect' && (
          <div className="contribution-correction">
            <label htmlFor="correct-meaning">
              Theo bạn đây là từ hoặc cụm từ nào?
            </label>

            <input
              id="correct-meaning"
              type="text"
              value={proposedMeaning}
              disabled={locked}
              placeholder="Nhập nghĩa bạn cho là đúng"
              onChange={(event) =>
                setProposedMeaning(event.target.value)
              }
            />
          </div>
        )}

        <p className="contribution-record-note">
          Nếu chưa đủ cơ sở đánh giá, bạn có thể bỏ qua video.
        </p>
      </section>

      {state === 'sending' && (
        <p role="status">Đang gửi đánh giá…</p>
      )}

      {error && (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {error}
        </p>
      )}

      <div className="contribution-review-actions">
        <button
          className="contribution-secondary-button"
          type="button"
          disabled={locked}
          onClick={onNext}
        >
          Bỏ qua
        </button>

        <button
          className="contribution-primary-button"
          type="button"
          disabled={
            state === 'sending' ||
            (state === 'idle' && !canSubmit)
          }
          onClick={() => void sendReview()}
        >
          {state === 'sending'
            ? 'Đang gửi…'
            : state === 'failed'
              ? 'Thử lại'
              : 'Gửi đánh giá'}
        </button>
      </div>
    </>
  )
}