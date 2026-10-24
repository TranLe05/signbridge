import { useState } from 'react'
import { Check, ChevronLeft, X } from 'lucide-react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import type { Prediction } from '../engine/types'

import '../recognition.css'

type Feedback = 'correct' | 'incorrect' | null
type TextMode = 'standard' | 'simplified'

const confidenceLabel = (c: number) => (c >= 0.8 ? 'Cao' : c >= 0.5 ? 'Trung bình' : 'Thấp')

export function RecognitionResultPage() {
  const navigate = useNavigate()
  const prediction = (useLocation().state as { prediction?: Prediction } | null)?.prediction
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [mode, setMode] = useState<TextMode>('standard')

  // Không có kết quả thật (mở thẳng URL / tải lại trang) thì quay về màn camera, không hiện dữ liệu giả.
  if (!prediction) return <Navigate to="/camera" replace />

  const text = (mode === 'simplified' ? prediction.textSimplified : prediction.textStandard) ?? prediction.signName ?? ''
  const percent = Math.round(prediction.confidence * 100)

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

          <h2>{text}</h2>

          <strong>
            Độ tin cậy: {confidenceLabel(prediction.confidence)} · {percent}%
          </strong>

          <div className="result-mode" role="group" aria-label="Kiểu hiển thị câu">
            <button type="button" aria-pressed={mode === 'standard'} onClick={() => setMode('standard')}>
              Tiếng Việt chuẩn
            </button>
            <button type="button" aria-pressed={mode === 'simplified'} onClick={() => setMode('simplified')}>
              Dễ hiểu
            </button>
          </div>

          {prediction.topK.length > 1 && (
            <p className="result-alternatives">
              Có thể là: {prediction.topK.slice(1).map((k) => `${k.signName} (${Math.round(k.confidence * 100)}%)`).join(', ')}
            </p>
          )}

          <p>Kết quả có thể chưa chính xác. Hãy kiểm tra trước khi sử dụng.</p>
        </section>

        <section className="result-feedback" aria-labelledby="feedback-title">
          <h3 id="feedback-title">Kết quả này có đúng không?</h3>

          <div className="result-feedback__actions">
            <button
              className={`feedback-button feedback-button--correct ${feedback === 'correct' ? 'is-selected' : ''}`}
              type="button"
              onClick={() => setFeedback('correct')}
            >
              <Check size={17} />
              <span>Đúng</span>
            </button>

            <button
              className={`feedback-button feedback-button--incorrect ${feedback === 'incorrect' ? 'is-selected' : ''}`}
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

        <button className="result-retry-button" type="button" onClick={() => navigate('/camera')}>
          Nhận diện ký hiệu khác
        </button>
      </div>
    </AppScreen>
  )
}
