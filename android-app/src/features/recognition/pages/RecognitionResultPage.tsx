import { useState } from 'react'
import { Check, ChevronLeft, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../recognition.css'

type Feedback = 'correct' | 'incorrect' | null

export function RecognitionResultPage() {
  const navigate = useNavigate()
  const [feedback, setFeedback] = useState<Feedback>(null)

  return (
    <AppScreen activeNavigation="camera">
      <div className="result-page">
        <header className="result-header">
          <button
            className="result-back-button"
            type="button"
            aria-label="Quay lại màn nhận diện"
            onClick={() => navigate('/camera')}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Kết quả nhận diện</h1>
        </header>

        <div className="result-status">
          <Check size={13} strokeWidth={2.5} />
          <span>Đã nhận diện</span>
        </div>

        <section className="result-card">
          <span className="result-card__label">Kết quả</span>

          <h2>Xin chào</h2>

          <strong>Độ tin cậy: Cao · 92%</strong>

          <p>
            Kết quả có thể chưa chính xác. Hãy kiểm tra trước khi sử dụng.
          </p>
        </section>

        <section
          className="result-feedback"
          aria-labelledby="feedback-title"
        >
          <h3 id="feedback-title">Kết quả này có đúng không?</h3>

          <div className="result-feedback__actions">
            <button
              className={`feedback-button feedback-button--correct ${
                feedback === 'correct' ? 'is-selected' : ''
              }`}
              type="button"
              onClick={() => setFeedback('correct')}
            >
              <Check size={17} />
              <span>Đúng</span>
            </button>

            <button
              className={`feedback-button feedback-button--incorrect ${
                feedback === 'incorrect' ? 'is-selected' : ''
              }`}
              type="button"
              onClick={() => setFeedback('incorrect')}
            >
              <X size={17} />
              <span>Sai</span>
            </button>
          </div>

          {feedback && (
            <p className="feedback-message">
              {feedback === 'correct'
                ? 'Cảm ơn bạn đã xác nhận kết quả.'
                : 'Cảm ơn bạn. Phản hồi sẽ giúp cải thiện khả năng nhận diện.'}
            </p>
          )}
        </section>

        <button
          className="result-retry-button"
          type="button"
          onClick={() => navigate('/camera')}
        >
          Nhận diện ký hiệu khác
        </button>
      </div>
    </AppScreen>
  )
}