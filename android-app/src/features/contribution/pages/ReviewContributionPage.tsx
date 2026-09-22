import {
  Check,
  ChevronLeft,
  Play,
  Star,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../contribution.css'

type MeaningReview =
  | 'correct'
  | 'incorrect'
  | null

export function ReviewContributionPage() {
  const navigate = useNavigate()

  const [rating, setRating] =
    useState(0)

  const [
    meaningReview,
    setMeaningReview,
  ] = useState<MeaningReview>(null)

  const [
    proposedMeaning,
    setProposedMeaning,
  ] = useState('')

  const [
    reviewCount,
    setReviewCount,
  ] = useState(2)

  const [submitted, setSubmitted] =
    useState(false)

  const canSubmit =
    rating > 0 &&
    meaningReview !== null &&
    (
      meaningReview === 'correct' ||
      proposedMeaning.trim().length > 0
    )

  function submitReview() {
    if (!canSubmit) {
      return
    }

    setSubmitted(true)
  }

  function loadNextVideo() {
    setRating(0)
    setMeaningReview(null)
    setProposedMeaning('')
    setSubmitted(false)
    setReviewCount((currentValue) =>
      currentValue === 5
        ? 1
        : currentValue + 1,
    )
  }

  return (
    <AppScreen
      activeNavigation="profile"
      showNavigation={false}
    >
      <div className="contribution-review-page">
        <header className="contribution-review-header">
          <button
            className="contribution-back"
            type="button"
            aria-label="Quay lại trang đóng góp"
            onClick={() =>
              navigate('/contribute')
            }
          >
            <ChevronLeft
              size={22}
              strokeWidth={2.4}
            />
          </button>

          <h1>Đánh giá video</h1>

          <span>
            {reviewCount}/5
          </span>
        </header>

        {submitted ? (
          <section className="contribution-review-success">
            <div
              className="contribution-review-success__icon"
              aria-hidden="true"
            >
              <Check
                size={26}
                strokeWidth={2.5}
              />
            </div>

            <h2>Cảm ơn bạn đã đánh giá</h2>

            <p>
              Phản hồi của bạn sẽ được tổng hợp cùng
              các đánh giá khác để xác minh video.
            </p>

            <button
              className="contribution-primary-button"
              type="button"
              onClick={loadNextVideo}
            >
              Đánh giá video tiếp theo
            </button>

            <button
              className="contribution-secondary-button"
              type="button"
              onClick={() =>
                navigate('/contribute')
              }
            >
              Kết thúc
            </button>
          </section>
        ) : (
          <>
            <section className="contribution-review-video">
              <span>VIDEO CẦN ĐÁNH GIÁ</span>

              <div className="contribution-review-play">
                <Play
                  size={25}
                  fill="currentColor"
                />
              </div>
            </section>

            <section className="contribution-review-meaning">
              <span>
                Người đóng góp cho rằng ký hiệu này là:
              </span>

              <strong>Xin chào</strong>
            </section>

            <section className="contribution-review-section">
              <h2>
                1. Chất lượng video thế nào?
              </h2>

              <div
                className="contribution-star-rating"
                aria-label="Đánh giá chất lượng video"
              >
                {[1, 2, 3, 4, 5].map(
                  (value) => (
                    <button
                      key={value}
                      type="button"
                      aria-label={`${value} sao`}
                      onClick={() =>
                        setRating(value)
                      }
                    >
                      <Star
                        size={28}
                        fill={
                          rating >= value
                            ? 'currentColor'
                            : 'none'
                        }
                      />
                    </button>
                  ),
                )}
              </div>

              <div className="contribution-rating-labels">
                <span>Rất kém</span>
                <span>Rất tốt</span>
              </div>
            </section>

            <section className="contribution-review-section">
              <h2>
                2. Ký hiệu có đúng nghĩa
                “Xin chào” không?
              </h2>

              <div className="contribution-review-choice">
                <button
                  className={`contribution-review-choice__correct ${
                    meaningReview === 'correct'
                      ? 'is-selected'
                      : ''
                  }`}
                  type="button"
                  onClick={() =>
                    setMeaningReview('correct')
                  }
                >
                  <Check size={18} />

                  <span>Đúng</span>
                </button>

                <button
                  className={`contribution-review-choice__incorrect ${
                    meaningReview === 'incorrect'
                      ? 'is-selected'
                      : ''
                  }`}
                  type="button"
                  onClick={() =>
                    setMeaningReview('incorrect')
                  }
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
                    placeholder="Nhập nghĩa bạn cho là đúng"
                    onChange={(event) =>
                      setProposedMeaning(
                        event.target.value,
                      )
                    }
                  />
                </div>
              )}
            </section>

            <div className="contribution-review-actions">
              <button
                className="contribution-secondary-button"
                type="button"
                onClick={loadNextVideo}
              >
                Bỏ qua
              </button>

              <button
                className="contribution-primary-button"
                type="button"
                disabled={!canSubmit}
                onClick={submitReview}
              >
                Gửi đánh giá
              </button>
            </div>
          </>
        )}
      </div>
    </AppScreen>
  )
}