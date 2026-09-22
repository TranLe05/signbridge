import {
  BookOpenCheck,
  ChevronRight,
  Clock3,
  Trophy,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../flashcards.css'

const progressStats = [
  {
    value: 48,
    label: 'Đã học',
  },
  {
    value: 16,
    label: 'Đang học',
  },
  {
    value: 21,
    label: 'Thành thạo',
  },
]

export function FlashcardHomePage() {
  return (
    <AppScreen activeNavigation="flashcards">
      <div className="flashcard-home-page">
        <header className="flashcard-home-header">
          <span className="flashcard-home-header__eyebrow">
            Học &amp; luyện tập
          </span>

          <h1>Ôn tập ký hiệu</h1>

          <p>
            Ôn lại các ký hiệu theo tiến độ học của bạn.
          </p>
        </header>

        <section
          className="flashcard-today-card"
          aria-labelledby="flashcard-today-title"
        >
          <div className="flashcard-today-card__top">
            <span className="flashcard-today-card__icon">
              <Clock3 size={19} aria-hidden="true" />
            </span>

            <span>Hôm nay</span>
          </div>

          <div className="flashcard-today-card__content">
            <div>
              <h2 id="flashcard-today-title">
                12 thẻ cần ôn
              </h2>

              <p>
                Tiếp tục luyện tập để ghi nhớ ký hiệu lâu hơn.
              </p>
            </div>

            <BookOpenCheck
              size={42}
              strokeWidth={1.7}
              aria-hidden="true"
            />
          </div>

          <Link
            className="flashcard-primary-action"
            to="/flashcards/practice"
          >
            <span>Bắt đầu ôn tập</span>

            <ChevronRight size={17} />
          </Link>
        </section>

        <section
          className="flashcard-progress-section"
          aria-labelledby="flashcard-progress-title"
        >
          <div className="flashcard-section-heading">
            <h2 id="flashcard-progress-title">
              Tiến độ học tập
            </h2>

            <Trophy
              size={17}
              strokeWidth={1.9}
              aria-hidden="true"
            />
          </div>

          <div className="flashcard-progress-grid">
            {progressStats.map((stat) => (
              <article
                key={stat.label}
                className="flashcard-progress-card"
              >
                <strong>{stat.value}</strong>
                <span>{stat.label}</span>
              </article>
            ))}
          </div>
        </section>

        <section
          className="flashcard-overview"
          aria-labelledby="flashcard-overview-title"
        >
          <h2 id="flashcard-overview-title">
            Hoạt động
          </h2>

          <div className="flashcard-overview-list">
            <Link
              className="flashcard-overview-item"
              to="/flashcards/practice"
            >
              <span>
                <strong>Thẻ cần ôn</strong>

                <small>
                  12 ký hiệu đang chờ bạn luyện tập
                </small>
              </span>

              <ChevronRight size={18} />
            </Link>

            <div className="flashcard-overview-item">
              <span>
                <strong>Lần ôn gần nhất</strong>

                <small>
                  10 thẻ · 8 thẻ ghi nhớ tốt
                </small>
              </span>
            </div>
          </div>
        </section>
      </div>
    </AppScreen>
  )
}