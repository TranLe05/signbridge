import { SelectControl } from '../../../components/forms/SelectControl'

import {
  BookOpenCheck,
  ChevronRight,
  Clock3,
  Trophy,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/feedback/AsyncState'
import { AppScreen } from '../../../components/layout/AppScreen'
import { AuthExpiredError } from '../../auth/auth.service'
import {
  getLearningOverview,
  LearningUnavailableError,
} from '../learning.service'
import type { LearningOverview } from '../learning.type'

import '../flashcards.css'

type LoadState = 'loading' | 'ready' | 'unavailable' | 'error'

function formatSessionTime(value: string): string {
  const date = new Date(value)

  return Number.isFinite(date.getTime())
    ? date.toLocaleString('vi-VN')
    : 'Chưa có thời gian hợp lệ'
}

export function FlashcardHomePage() {
  const navigate = useNavigate()

  const [state, setState] = useState<LoadState>('loading')
  const [overview, setOverview] = useState<LearningOverview | null>(
    null,
  )
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState(0)
  const [selectedDeckId, setSelectedDeckId] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadOverview() {
      try {
        const data = await getLearningOverview(controller.signal)

        if (controller.signal.aborted) return

        setOverview(data)
        setState('ready')
      } catch (error) {
        if (controller.signal.aborted) return

        if (error instanceof AuthExpiredError) {
          navigate('/login', { replace: true })
          return
        }

        if (error instanceof LearningUnavailableError) {
          setState('unavailable')
          setMessage(
            'Nội dung ôn tập hiện chưa sẵn sàng. ' +
              'Bạn có thể tra cứu ký hiệu trong từ điển.',
          )
          return
        }

        setState('error')
        setMessage(
          'Không tải được nội dung ôn tập. Vui lòng thử lại.',
        )
      }
    }

    void loadOverview()

    return () => controller.abort()
  }, [retry, navigate])

  const selectedDeck =
    overview?.decks.find(
      (deck) => deck.id === selectedDeckId,
    ) ??
    overview?.decks.find(
      (deck) => deck.canPractice && deck.totalCards > 0,
    ) ??
    overview?.decks[0] ??
    null

  const canStart = Boolean(
    selectedDeck?.canPractice &&
      selectedDeck.totalCards > 0,
  )

  const dueCards = overview?.progress?.dueCards ?? null
  const lastSession = overview?.lastSession ?? null

  const progressStats = [
    {
      label: 'Đã ôn',
      value: overview?.progress?.learned ?? null,
    },
    {
      label: 'Chưa nhớ',
      value: overview?.progress?.learning ?? null,
    },
    {
      label: 'Đã nhớ',
      value: overview?.progress?.mastered ?? null,
    },
  ]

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

        {state === 'loading' && (
          <AsyncState
            kind="loading"
            title="Đang tải nội dung ôn tập…"
          />
        )}

        {(state === 'unavailable' || state === 'error') && (
          <>
            <AsyncState
              kind={state}
              title={
                state === 'error'
                  ? 'Không tải được nội dung ôn tập'
                  : 'Chức năng ôn tập chưa sẵn sàng'
              }
              description={message}
              action={{
                label: 'Thử lại',
                onClick: () => {
                  setState('loading')
                  setOverview(null)
                  setMessage('')
                  setRetry((value) => value + 1)
                },
              }}
            />

            <Link
              className="flashcard-primary-action"
              to="/dictionary"
            >
              <span>Mở từ điển ký hiệu</span>
              <ChevronRight size={17} />
            </Link>
          </>
        )}

        {state === 'ready' && overview && (
          <>
            {overview.decks.length === 0 ? (
              <AsyncState
                kind="empty"
                title="Chưa có bộ thẻ để ôn tập"
                description="Bạn có thể tra cứu ký hiệu trong từ điển."
                action={{
                  label: 'Mở từ điển',
                  onClick: () => navigate('/dictionary'),
                }}
              />
            ) : (
              <section
                className="flashcard-today-card"
                aria-labelledby="flashcard-today-title"
              >
                <div className="flashcard-today-card__top">
                  <span className="flashcard-today-card__icon">
                    <Clock3
                      size={19}
                      aria-hidden="true"
                    />
                  </span>

                  <span>Hôm nay</span>
                </div>

                <div className="flashcard-today-card__content">
                  <div>
                    <h2 id="flashcard-today-title">
                      {dueCards === null
                        ? 'Sẵn sàng ôn tập'
                        : `${dueCards} thẻ cần ôn`}
                    </h2>

                    <p>
                      Chọn bộ thẻ để bắt đầu luyện tập.
                    </p>
                  </div>

                  <BookOpenCheck
                    size={42}
                    strokeWidth={1.7}
                    aria-hidden="true"
                  />
                </div>

                <label
                  htmlFor="learning-deck"
                  style={{
                    display: 'block',
                    margin: '14px 0 8px',
                    fontSize: 14,
                    fontWeight: 600,
                  }}
                >
                  Bộ thẻ
                </label>

                <SelectControl
                  id="learning-deck"
                  label="Bộ thẻ"
                  value={selectedDeck?.id ?? ''}
                  options={overview.decks.map(deck => ({ value: deck.id, label: deck.title }))}
                  onChange={setSelectedDeckId}
                  fullWidth
                  readOnlyWhenSingle
                />

                {selectedDeck && (
                  <p
                    style={{
                      fontSize: 12,
                      lineHeight: 1.7,
                    }}
                  >
                    {selectedDeck.totalCards} thẻ
                    {selectedDeck.categoryName
                      ? ` · ${selectedDeck.categoryName}`
                      : ''}
                  </p>
                )}

                {canStart && selectedDeck && <Link className="flashcard-primary-action"
                  to={`/flashcards/study?deckId=${encodeURIComponent(selectedDeck.id)}`}>
                  <span>Học từ vựng theo chủ đề</span><ChevronRight size={17} />
                </Link>}
                <Link className="flashcard-overview-item" to="/flashcards/sentences">Học câu mẫu theo chủ đề<ChevronRight size={17} /></Link>

                {canStart && selectedDeck ? (
                  <Link
                    className="flashcard-primary-action"
                    to={
                      '/flashcards/practice?deckId=' +
                      encodeURIComponent(selectedDeck.id)
                    }
                  >
                    <span>Luyện tập nhận biết</span>
                    <ChevronRight size={17} />
                  </Link>
                ) : (
                  <>
                    <button
                      className="flashcard-primary-action"
                      type="button"
                      disabled
                      style={{
                        width: '100%',
                        border: 0,
                        fontFamily: 'inherit',
                        opacity: 0.5,
                        cursor: 'not-allowed',
                      }}
                    >
                      Chưa thể bắt đầu
                    </button>

                    <p
                      style={{
                        fontSize: 12,
                        lineHeight: 1.7,
                      }}
                    >
                      Bộ thẻ này chưa có nội dung phù hợp hoặc cần quyền Pro.
                    </p>
                  </>
                )}
              </section>
            )}

            <Link className="plans-link" to="/plans">Xem gói và quyền học theo chủ đề</Link>

            <section
              className="flashcard-progress-section"
              aria-labelledby="flashcard-progress-title"
            >
              <div className="flashcard-section-heading">
                <div>
                  <h2 id="flashcard-progress-title">
                    Tiến độ học tập
                  </h2>

                </div>

                <Trophy
                  size={17}
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
              </div>

              {overview.progress ? (
                <div className="flashcard-progress-grid">
                  {progressStats.map((stat) => (
                    <article
                      key={stat.label}
                      className="flashcard-progress-card"
                    >
                      <strong>
                        {stat.value ?? '—'}
                      </strong>

                      <span>{stat.label}</span>
                    </article>
                  ))}
                </div>
              ) : (
                <p
                  style={{
                    fontSize: 14,
                    lineHeight: 1.7,
                  }}
                >
                  Chưa có dữ liệu tiến độ học tập.
                </p>
              )}
            </section>

            <Link className="flashcard-overview-item" to="/learning/progress">
              <span><strong>Xem tiến độ chi tiết</strong></span>
              <ChevronRight size={18} aria-hidden="true" />
            </Link>

            <section
              className="flashcard-overview"
              aria-labelledby="flashcard-overview-title"
            >
              <h2 id="flashcard-overview-title">
                Hoạt động
              </h2>

              <div className="flashcard-overview-list">
                <div className="flashcard-overview-item">
                  <span>
                    <strong>Lần ôn gần nhất</strong>

                    {lastSession ? (
                      <>
                        <small>
                          {formatSessionTime(
                            lastSession.completedAt,
                          )}
                        </small>

                        <small>
                          Trả lời đúng {lastSession.correct}/
                          {lastSession.total} thẻ
                        </small>

                        <small>
                          Tự đánh giá nhớ {lastSession.remembered}/
                          {lastSession.total} thẻ
                        </small>
                      </>
                    ) : (
                      <small>
                        Lịch sử phiên ôn tập chưa được hỗ trợ
                      </small>
                    )}
                  </span>
                </div>

                <Link
                  className="flashcard-overview-item"
                  to="/dictionary"
                >
                  <span>
                    <strong>Tra cứu ký hiệu</strong>
                    <small>
                      Mở từ điển để tìm hiểu thêm
                    </small>
                  </span>

                  <ChevronRight size={18} />
                </Link>
              </div>
            </section>
          </>
        )}
      </div>
    </AppScreen>
  )
}
