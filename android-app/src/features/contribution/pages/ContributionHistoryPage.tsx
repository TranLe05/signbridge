
import {
  BadgeCheck,
  ChevronLeft,
  CircleX,
  Clock3,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/feedback/AsyncState'
import { AppScreen } from '../../../components/layout/AppScreen'
import { AuthExpiredError } from '../../auth/auth.service'

import {
  ContributionHistoryUnavailableError,
  getContributionHistory,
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

function ContributionCard({
  item,
}: {
  item: ContributionHistoryItem
}) {
  return (
    <article className="contribution-history-card">
      <Link className="plans-link" to={`/contribute/${encodeURIComponent(item.id)}/consents`}>Quản lý quyền sử dụng video</Link>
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
            Chờ xử lý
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
          Đóng góp đang ở trạng thái chờ xử lý.
          Trạng thái này có thể bao gồm bản nháp
          chưa hoàn tất tải video.
        </p>
      )}

      {item.status === 'accepted' && (
        <p className="contribution-record-note">
          Đóng góp đã đạt kiểm định.
          Thông tin điểm thưởng chưa có trong API
          lịch sử hiện tại.
        </p>
      )}

      {item.status === 'rejected' && (
        <p className="contribution-rejected-note">
          Đóng góp không đạt kiểm định.
          API lịch sử hiện chưa cung cấp lý do cụ thể.
        </p>
      )}
    </article>
  )
}

export function ContributionHistoryPage() {
  const navigate = useNavigate()

  // FE dùng cursor nội bộ để điều hướng theo trang.
  // Backend thực tế sử dụng page/pageSize.
  const [cursors, setCursors] = useState<Array<string | null>>([
    null,
  ])

  const [retry, setRetry] = useState(0)

  const [result, setResult] = useState<HistoryState>({
    key: '',
    status: 'loading',
  })

  const cursor = cursors[cursors.length - 1] ?? null
  const pageNumber = cursors.length

  const requestKey = JSON.stringify([
    cursor,
    retry,
  ])

  const current: HistoryState =
    result.key === requestKey
      ? result
      : {
          key: requestKey,
          status: 'loading',
        }

  useEffect(() => {
    const controller = new AbortController()

    async function loadHistory() {
      try {
        const data = await getContributionHistory(
          {
            filter: 'all',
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
          navigate('/login', {
            replace: true,
            state: {
              from: '/contribute/history',
            },
          })
          return
        }

        if (
          error instanceof ContributionHistoryUnavailableError
        ) {
          setResult({
            key: requestKey,
            status: 'unavailable',
            message:
              'Chức năng lịch sử đóng góp chưa sẵn sàng.',
          })
          return
        }

        setResult({
          key: requestKey,
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Không tải được lịch sử đóng góp.',
        })
      }
    }

    void loadHistory()

    return () => {
      controller.abort()
    }
  }, [cursor, retry, requestKey, navigate])

  function goToNextPage(nextCursor: string) {
    if (current.status !== 'ready') return

    setCursors((previous) => {
      const activeCursor =
        previous[previous.length - 1] ?? null

      if (activeCursor !== cursor) {
        return previous
      }

      return [...previous, nextCursor]
    })
  }

  function goToPreviousPage() {
    setCursors((previous) => {
      if (previous.length <= 1) return previous

      return previous.slice(0, -1)
    })
  }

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
            <ChevronLeft
              size={22}
              strokeWidth={2.4}
            />
          </button>

          <h1>Đóng góp của tôi</h1>
        </header>

        <p className="contribution-record-note">
          Danh sách đóng góp được tải từ tài khoản của bạn.
          Bộ lọc trạng thái và thống kê tổng hợp
          sẽ được bổ sung khi Backend hỗ trợ.
        </p>

        <section
          className="contribution-history-list"
          aria-label="Danh sách đóng góp"
          aria-busy={current.status === 'loading'}
        >
          {current.status === 'loading' && (
            <AsyncState
              kind="loading"
              title="Đang tải lịch sử đóng góp…"
            />
          )}

          {(
            current.status === 'unavailable' ||
            current.status === 'error'
          ) && (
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
                onClick: () => {
                  setRetry((value) => value + 1)
                },
              }}
            />
          )}

          {current.status === 'ready' && (
            <>
              {current.data.items.length === 0 ? (
                <AsyncState
                  kind="empty"
                  title={
                    pageNumber > 1
                      ? 'Không có đóng góp ở trang này'
                      : 'Bạn chưa có đóng góp nào'
                  }
                  description={
                    'Các đóng góp đã tạo sẽ được ' +
                    'hiển thị tại đây.'
                  }
                  action={
                    pageNumber > 1
                      ? {
                          label: 'Trang trước',
                          onClick: goToPreviousPage,
                        }
                      : {
                          label: 'Về trung tâm đóng góp',
                          onClick: () => navigate('/contribute'),
                        }
                  }
                />
              ) : (
                current.data.items.map((item) => (
                  <ContributionCard
                    key={item.id}
                    item={item}
                  />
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
                  disabled={pageNumber <= 1}
                  onClick={goToPreviousPage}
                >
                  Trang trước
                </button>

                <span style={{ fontSize: 12 }}>
                  Trang {pageNumber}
                </span>

                <button
                  className="contribution-primary-button"
                  type="button"
                  disabled={!current.data.nextCursor}
                  onClick={() => {
                    if (current.data.nextCursor) {
                      goToNextPage(
                        current.data.nextCursor,
                      )
                    }
                  }}
                >
                  Trang sau
                </button>
              </div>

              <div
                style={{
                  textAlign: 'center',
                  marginTop: 16,
                }}
              >
                <button
                  className="contribution-secondary-button"
                  type="button"
                  onClick={() => {
                    setRetry((value) => value + 1)
                  }}
                >
                  Cập nhật lịch sử
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </AppScreen>
  )
}
