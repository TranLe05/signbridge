import {
  Check,
  RotateCcw,
} from 'lucide-react'
import {
  useLocation,
  useNavigate,
} from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../flashcards.css'

interface FlashcardResultState {
  total?: number
  remembered?: number
  hard?: number
  forgot?: number
}

export function FlashcardResultPage() {
  const navigate = useNavigate()
  const location = useLocation()

  const state =
    location.state as FlashcardResultState | null

  const total = state?.total ?? 12
  const remembered = state?.remembered ?? 8
  const hard = state?.hard ?? 3
  const forgot = state?.forgot ?? 1

  return (
    <AppScreen
      activeNavigation="flashcards"
      showNavigation={false}
    >
      <div className="flashcard-result-page">
        <div
          className="flashcard-result-icon"
          aria-hidden="true"
        >
          <Check
            size={29}
            strokeWidth={2.5}
          />
        </div>

        <header className="flashcard-result-header">
          <h1>Hoàn thành!</h1>

          <p>
            Bạn đã hoàn thành phiên ôn tập hôm nay.
          </p>
        </header>

        <section className="flashcard-result-summary">
          <strong>{total}</strong>
          <span>thẻ đã ôn</span>
        </section>

        <section className="flashcard-result-stats">
          <article>
            <strong>{remembered}</strong>
            <span>Nhớ tốt</span>
          </article>

          <article>
            <strong>{hard}</strong>
            <span>Cần ôn thêm</span>
          </article>

          <article>
            <strong>{forgot}</strong>
            <span>Chưa nhớ</span>
          </article>
        </section>

        <div className="flashcard-result-actions">
          <button
            className="flashcard-result-primary"
            type="button"
            onClick={() =>
              navigate('/flashcards/practice')
            }
          >
            <RotateCcw size={17} />
            <span>Ôn tập lại</span>
          </button>

          <button
            className="flashcard-result-secondary"
            type="button"
            onClick={() => navigate('/flashcards')}
          >
            Về Flashcard
          </button>
        </div>
      </div>
    </AppScreen>
  )
}