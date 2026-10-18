import {
  BadgeCheck,
  ChevronLeft,
  CircleX,
  Clock3,
  Star,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/feedback/AsyncState'
import { AppScreen } from '../../../components/layout/AppScreen'
import { AuthExpiredError } from '../../auth/auth.service'
import {
  ContributionHistoryUnavailableError,
  getContributionHistory,
  type ContributionHistoryFilter,
  type ContributionHistoryItem,
  type ContributionHistoryPageData,
} from '../contribution.history'

import '../contribution.css'

type HistoryState =
  | {
      key: string
      status: 'loading'
    }
  | {
      key: string
      status: 'ready'
      data: ContributionHistoryPageData
    }
  | {
      key: string
      status: 'unavailable' | 'error'
      message: string
    }

interface HistoryQueryState {
  filter: ContributionHistoryFilter
  cursors: Array<string | null>
}

const FILTERS: ReadonlyArray<{
  id: ContributionHistoryFilter
  label: string
}> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'pending', label: 'Chờ kiểm định' },
  { id: 'accepted', label: 'Đạt' },
  { id: 'rejected', label: 'Không đạt' },
]

function ContributionCard({
  item,
}: {
  item: ContributionHistoryItem
}) {
  return (
    <article className="contribution-history-card">
      <div className="contribution-history-card__header">
        <div>
          <strong style={{ overflowWrap: 'anywhere' }}>
            {item.meaning}
          </strong>

          <span>
            {new Date(item.createdAt).toLocaleDateString('vi-VN')}
          </span>
        </div>

        {item.status === 'pending' && (
          <span className="contribution-status contribution-status--pending">
            <Clock3 size={14} />
            Chờ kiểm định
          </span>
        )}

        {item.status === 'accepted' && (
          <span className="contribution-status contribution-status--accepted">
            <BadgeCheck size={14} />
            Đạt kiểm định
          </span>
        )}

        {item.status === 'rejected' && (
          <span className="contribution-status contribution-status--rejected">
            <CircleX size={14} />
            Không đạt
          </span>
        )}
      </div>

      <div className="contribution-history-detail">
        <div>
          <span>Mã đóng góp</span>

          <strong
            style={{
              maxWidth: '65%',
              overflowWrap: 'anywhere',
              textAlign: 'right',
            }}
          >
            {item.id}
          </strong>
        </div>
      </div>

      {item.status === 'pending' && (
        <p className="contribution-record-note">
          Video đang chờ kiểm định, chưa được ghi nhận điểm.
        </p>
      )}

      {item.status === 'accepted' && (
        item.pointsAwarded === null ? (
          <p className="contribution-record-note">
            Chưa có dữ liệu điểm được ghi nhận.
          </p>
        ) : (
          <div className="contribution-points-earned">
            <Star size={14} fill="currentColor" />

            <span>
              {item.pointsAwarded > 0 ? '+' : ''}
              {item.pointsAwarded} điểm đã ghi nhận
            </span>
          </div>
        )
      )}

      {item.status === 'rejected' && (
        <p
          className="contribution-rejected-note"
          style={{ overflowWrap: 'anywhere' }}
        >
          {item.rejectionReason?.trim() ||
            'Video không đạt điều kiện kiểm định.'}
        </p>
      )}
    </article>
  )
}

export function ContributionHistoryPage() {
  const navigate = useNavigate()

  const [query, setQuery] = useState<HistoryQueryState>({
    filter: 'all',
    cursors: [null],
  })

  const [retry, setRetry] = useState(0)

  const [result, setResult] = useState<HistoryState>({
    key: '',
    status: 'loading',
  })

  const filter = query.filter
  const cursor = query.cursors[query.cursors.length - 1] ?? null
  const requestKey = JSON.stringify([filter, cursor, retry])

  const current: HistoryState =
    result.key === requestKey
      ? result
      : { key: requestKey, status: 'loading' }

  useEffect(() => {
    const controller = new AbortController()

    setResult({
      key: requestKey,
      status: 'loading',
    })

    async function loadHistory() {
      try {
        const data = await getContributionHistory(
          {
            filter,
            cursor,
            pageSize: 20,
          },
          controller.signal,
        )

        if (controller.signal.aborted) return

        setResult({
          key: requestKey,
          status: 'ready',
          data,
        })
      } catch (error) {
        if (controller.signal.aborted) return

        if (error instanceof AuthExpiredError) {
          navigate('/login', { replace: true })
          return
        }

        if (error instanceof ContributionHistoryUnavailableError) {
          setResult({
            key: requestKey,
            status: 'unavailable',
            message:
              'Lịch sử đóng góp hiện chưa sẵn sàng. ' +
              'Chưa thể tải trạng thái và điểm của bạn.',
          })
          return
        }

        setResult({
          key: requestKey,
          status: 'error',
          message:
            'Không tải được lịch sử đóng góp. Vui lòng thử lại.',
        })
      }
    }

    void loadHistory()

    return () => controller.abort()
  }, [filter, cursor, retry, requestKey, navigate])

  function changeFilter(nextFilter: ContributionHistoryFilter) {
    setQuery((previous) =>
      previous.filter === nextFilter
        ? previous
        : {
            filter: nextFilter,
            cursors: [null],
          },
    )
  }

  function goToNextPage(nextCursor: string) {
    setQuery((previous) => {
      const previousCursor =
        previous.cursors[previous.cursors.length - 1] ?? null

      if (
        previous.filter !== filter ||
        previousCursor !== cursor
      ) {
        return previous
      }

      return {
        ...previous,
        cursors: [...previous.cursors, nextCursor],
      }
    })
  }

  function goToPreviousPage() {
    setQuery((previous) => {
      const previousCursor =
        previous.cursors[previous.cursors.length - 1] ?? null

      if (
        previous.filter !== filter ||
        previousCursor !== cursor ||
        previous.cursors.length <= 1
      ) {
        return previous
      }

      return {
        ...previous,
        cursors: previous.cursors.slice(0, -1),
      }
    })
  }

  const summary =
    current.status === 'ready' ? current.data.summary : null

  return (
    <AppScreen activeNavigation="profile">
      <div className="contribution-history-page">
        <header className="contribution-header">
          <button
            className="contribution-back"
            type="button"
            aria-label="Quay lại trang đóng góp"
            onClick={() => navigate('/contribute')}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Đóng góp của tôi</h1>
        </header>

        {summary && (
          <section
            className="contribution-history-summary"
            aria-label="Tổng số đóng góp theo trạng thái"
          >
            <article>
              <strong>{summary.accepted}</strong>
              <span>Đã đạt</span>
            </article>

            <article>
              <strong>{summary.pending}</strong>
              <span>Đang chờ</span>
            </article>

            <article>
              <strong>{summary.rejected}</strong>
              <span>Không đạt</span>
            </article>
          </section>
        )}

        {current.status === 'ready' && !summary && (
          <p className="contribution-record-note">
            Chưa có dữ liệu tổng hợp toàn bộ lịch sử.
          </p>
        )}

        <div
          className="contribution-history-filters"
          role="group"
          aria-label="Lọc đóng góp"
        >
          {FILTERS.map((option) => (
            <button
              key={option.id}
              className={filter === option.id ? 'is-active' : ''}
              type="button"
              aria-pressed={filter === option.id}
              onClick={() => changeFilter(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>

        <section
          className="contribution-history-list"
          aria-busy={current.status === 'loading'}
          aria-label="Danh sách đóng góp"
        >
          {current.status === 'loading' && (
            <AsyncState
              kind="loading"
              title="Đang tải lịch sử đóng góp…"
            />
          )}

          {(current.status === 'unavailable' ||
            current.status === 'error') && (
            <AsyncState
              kind={current.status}
              title={
                current.status === 'error'
                  ? 'Không tải được lịch sử'
                  : 'Lịch sử đóng góp chưa sẵn sàng'
              }
              description={current.message}
              action={{
                label: 'Thử lại',
                onClick: () => setRetry((value) => value + 1),
              }}
            />
          )}

          {current.status === 'ready' && (
            <>
              {current.data.items.length === 0 ? (
                <AsyncState
                  kind="empty"
                  title={
                    query.cursors.length > 1
                      ? 'Không có đóng góp ở trang này'
                      : filter === 'all'
                        ? 'Bạn chưa có đóng góp nào'
                        : 'Không có đóng góp trong nhóm này'
                  }
                  description="Bạn có thể quay video để tạo đóng góp mới."
                  action={{
                    label: 'Quay video đóng góp',
                    onClick: () => {
                      navigate('/contribute/record')
                    },
                  }}
                />
              ) : (
                current.data.items.map((item) => (
                  <ContributionCard key={item.id} item={item} />
                ))
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginTop: 12,
                }}
              >
                <button
                  className="contribution-secondary-button"
                  type="button"
                  disabled={query.cursors.length <= 1}
                  onClick={goToPreviousPage}
                >
                  Trang trước
                </button>

                <span style={{ fontSize: 12 }}>
                  Trang {query.cursors.length}
                </span>

                <button
                  className="contribution-primary-button"
                  type="button"
                  disabled={!current.data.nextCursor}
                  onClick={() => {
                    if (current.data.nextCursor) {
                      goToNextPage(current.data.nextCursor)
                    }
                  }}
                >
                  Trang sau
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </AppScreen>
  )
}