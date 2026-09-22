import { useState } from 'react'
import {
  ChevronLeft,
  Pause,
  Play,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../flashcards.css'

type MemoryLevel =
  | 'forgot'
  | 'hard'
  | 'remember'
  | 'easy'

interface FlashcardItem {
  id: number
  word: string
  topic: string
  level: string
}

const cards: FlashcardItem[] = [
  {
    id: 1,
    word: 'Xin chào',
    topic: 'Chào hỏi',
    level: 'Cơ bản',
  },
  {
    id: 2,
    word: 'Cảm ơn',
    topic: 'Lịch sự',
    level: 'Cơ bản',
  },
  {
    id: 3,
    word: 'Giúp đỡ',
    topic: 'Khẩn cấp',
    level: 'Hằng ngày',
  },
]

export function FlashcardPracticePage() {
  const navigate = useNavigate()

  const [currentIndex, setCurrentIndex] =
    useState(0)

  const [showAnswer, setShowAnswer] =
    useState(false)

  const [isPlaying, setIsPlaying] =
    useState(false)

  const [answers, setAnswers] = useState<
    MemoryLevel[]
  >([])

  const currentCard = cards[currentIndex]

  function handleAnswer(level: MemoryLevel) {
    const nextAnswers = [...answers, level]

    setAnswers(nextAnswers)
    setShowAnswer(false)
    setIsPlaying(false)

    if (currentIndex === cards.length - 1) {
      const remembered = nextAnswers.filter(
        (answer) =>
          answer === 'remember' ||
          answer === 'easy',
      ).length

      const hard = nextAnswers.filter(
        (answer) => answer === 'hard',
      ).length

      const forgot = nextAnswers.filter(
        (answer) => answer === 'forgot',
      ).length

      navigate('/flashcards/result', {
        state: {
          total: cards.length,
          remembered,
          hard,
          forgot,
        },
      })

      return
    }

    setCurrentIndex(
      (currentValue) => currentValue + 1,
    )
  }

  return (
    <AppScreen
      activeNavigation="flashcards"
      showNavigation={false}
    >
      <div className="flashcard-practice-page">
        <header className="flashcard-practice-header">
          <button
            className="flashcard-back-button"
            type="button"
            aria-label="Quay lại Flashcard"
            onClick={() => navigate('/flashcards')}
          >
            <ChevronLeft
              size={22}
              strokeWidth={2.4}
            />
          </button>

          <h1>Ôn tập</h1>

          <span>
            {currentIndex + 1}/{cards.length}
          </span>
        </header>

        <div className="flashcard-session-progress">
          <span
            style={{
              width: `${
                ((currentIndex + 1) /
                  cards.length) *
                100
              }%`,
            }}
          />
        </div>

        <section className="flashcard-learning-card">
          <span className="flashcard-learning-card__label">
            KÝ HIỆU
          </span>

          <div
            className={`flashcard-motion ${
              isPlaying ? 'is-playing' : ''
            }`}
            aria-hidden="true"
          >
            <span className="flashcard-motion__outer" />
            <span className="flashcard-motion__inner" />
          </div>

          <button
            className="flashcard-play-button"
            type="button"
            onClick={() =>
              setIsPlaying(
                (currentValue) => !currentValue,
              )
            }
          >
            {isPlaying ? (
              <Pause size={17} />
            ) : (
              <Play size={17} />
            )}

            <span>
              {isPlaying
                ? 'Tạm dừng'
                : 'Xem ký hiệu'}
            </span>
          </button>
        </section>

        {!showAnswer ? (
          <section className="flashcard-question">
            <h2>
              Bạn nhớ ký hiệu này có nghĩa là gì?
            </h2>

            <p>
              Quan sát chuyển động và thử nhớ trước
              khi xem đáp án.
            </p>

            <button
              className="flashcard-show-answer"
              type="button"
              onClick={() => setShowAnswer(true)}
            >
              Xem đáp án
            </button>
          </section>
        ) : (
          <section className="flashcard-answer">
            <div className="flashcard-answer__word">
              <span>Đáp án</span>

              <h2>{currentCard.word}</h2>

              <p>
                {currentCard.topic} ·{' '}
                {currentCard.level}
              </p>
            </div>

            <div className="flashcard-memory">
              <h3>
                Bạn nhớ ký hiệu này ở mức nào?
              </h3>

              <div className="flashcard-memory-grid">
                <button
                  className="flashcard-memory-button flashcard-memory-button--forgot"
                  type="button"
                  onClick={() =>
                    handleAnswer('forgot')
                  }
                >
                  Chưa nhớ
                </button>

                <button
                  className="flashcard-memory-button"
                  type="button"
                  onClick={() =>
                    handleAnswer('hard')
                  }
                >
                  Khó
                </button>

                <button
                  className="flashcard-memory-button"
                  type="button"
                  onClick={() =>
                    handleAnswer('remember')
                  }
                >
                  Nhớ
                </button>

                <button
                  className="flashcard-memory-button flashcard-memory-button--easy"
                  type="button"
                  onClick={() =>
                    handleAnswer('easy')
                  }
                >
                  Rất dễ
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </AppScreen>
  )
}