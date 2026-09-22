import {
  BadgeCheck,
  ChevronLeft,
  CircleX,
  Clock3,
  Star,
} from 'lucide-react'
import {
  useMemo,
  useState,
} from 'react'
import { useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../contribution.css'

type ContributionStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'

type ContributionFilter =
  | 'all'
  | ContributionStatus

interface ContributionItem {
  id: number
  meaning: string
  date: string
  status: ContributionStatus
  reviewed: number
  quality?: number
  correctVotes?: number
  points?: number
}

const contributions: ContributionItem[] = [
  {
    id: 1,
    meaning: 'Xin chào',
    date: '21/09/2026',
    status: 'pending',
    reviewed: 3,
  },
  {
    id: 2,
    meaning: 'Cảm ơn',
    date: '18/09/2026',
    status: 'accepted',
    reviewed: 5,
    quality: 4.6,
    correctVotes: 5,
    points: 1,
  },
  {
    id: 3,
    meaning: 'Xin lỗi',
    date: '16/09/2026',
    status: 'rejected',
    reviewed: 5,
    quality: 2.4,
    correctVotes: 4,
    points: 0,
  },
]

const filters: Array<{
  id: ContributionFilter
  label: string
}> = [
  {
    id: 'all',
    label: 'Tất cả',
  },
  {
    id: 'pending',
    label: 'Chờ',
  },
  {
    id: 'accepted',
    label: 'Đạt',
  },
  {
    id: 'rejected',
    label: 'Không đạt',
  },
]

export function ContributionHistoryPage() {
  const navigate = useNavigate()

  const [
    activeFilter,
    setActiveFilter,
  ] = useState<ContributionFilter>('all')

  const filteredContributions =
    useMemo(() => {
      if (activeFilter === 'all') {
        return contributions
      }

      return contributions.filter(
        (item) =>
          item.status === activeFilter,
      )
    }, [activeFilter])

  return (
    <AppScreen activeNavigation="profile">
      <div className="contribution-history-page">
        <header className="contribution-header">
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

          <h1>Đóng góp của tôi</h1>
        </header>

        <section className="contribution-history-summary">
          <article>
            <strong>12</strong>
            <span>Đã đạt</span>
          </article>

          <article>
            <strong>4</strong>
            <span>Đang chờ</span>
          </article>

          <article>
            <strong>2</strong>
            <span>Không đạt</span>
          </article>
        </section>

        <div
          className="contribution-history-filters"
          aria-label="Lọc đóng góp"
        >
          {filters.map((filter) => (
            <button
              key={filter.id}
              className={
                activeFilter === filter.id
                  ? 'is-active'
                  : ''
              }
              type="button"
              onClick={() =>
                setActiveFilter(filter.id)
              }
            >
              {filter.label}
            </button>
          ))}
        </div>

        <section className="contribution-history-list">
          {filteredContributions.map(
            (item) => (
              <article
                key={item.id}
                className="contribution-history-card"
              >
                <div className="contribution-history-card__header">
                  <div>
                    <strong>
                      {item.meaning}
                    </strong>

                    <span>
                      {item.date}
                    </span>
                  </div>

                  {item.status === 'pending' && (
                    <span className="contribution-status contribution-status--pending">
                      <Clock3 size={14} />
                      Đang đánh giá
                    </span>
                  )}

                  {item.status === 'accepted' && (
                    <span className="contribution-status contribution-status--accepted">
                      <BadgeCheck size={14} />
                      Đã xác nhận
                    </span>
                  )}

                  {item.status === 'rejected' && (
                    <span className="contribution-status contribution-status--rejected">
                      <CircleX size={14} />
                      Không đạt
                    </span>
                  )}
                </div>

                {item.status === 'pending' && (
                  <div className="contribution-review-progress">
                    <div>
                      {Array.from({
                        length: 5,
                      }).map((_, index) => (
                        <span
                          key={index}
                          className={
                            index <
                            item.reviewed
                              ? 'is-complete'
                              : ''
                          }
                        />
                      ))}
                    </div>

                    <small>
                      {item.reviewed}/5 lượt đánh giá
                    </small>
                  </div>
                )}

                {item.status !== 'pending' && (
                  <div className="contribution-history-detail">
                    <div>
                      <span>
                        Chất lượng
                      </span>

                      <strong>
                        {item.quality}/5
                      </strong>
                    </div>

                    <div>
                      <span>
                        Đúng nghĩa
                      </span>

                      <strong>
                        {item.correctVotes}/5
                      </strong>
                    </div>
                  </div>
                )}

                {item.status === 'accepted' && (
                  <div className="contribution-points-earned">
                    <Star
                      size={14}
                      fill="currentColor"
                    />

                    <span>
                      +{item.points} điểm
                    </span>
                  </div>
                )}

                {item.status === 'rejected' && (
                  <p className="contribution-rejected-note">
                    Video không đạt điều kiện để được
                    ghi nhận điểm.
                  </p>
                )}
              </article>
            ),
          )}

          {filteredContributions.length ===
            0 && (
            <div className="contribution-history-empty">
              Chưa có đóng góp trong nhóm này.
            </div>
          )}
        </section>
      </div>
    </AppScreen>
  )
}