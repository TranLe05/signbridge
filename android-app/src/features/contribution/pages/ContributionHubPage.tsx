
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  History,
  Star,
  Video,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { RewardHistory } from '../components/RewardHistory'
import { AppScreen } from '../../../components/layout/AppScreen'
import { AsyncState } from '../../../components/feedback/AsyncState'
import { AuthExpiredError } from '../../auth/auth.service'
import { RewardRedeemDialog } from '../components/RewardRedeemDialog'
import {
  fetchRewardBalance,
  type RewardBalance,
} from '../rewards.api'

import '../contribution.css'

type RewardState =
  | { status: 'loading' }
  | { status: 'ready'; data: RewardBalance }
  | { status: 'error'; message: string }

const POINTS_PER_ACCEPTED_VIDEO = 10
const PILOT_ACCEPTED_LIMIT = 5

export function ContributionHubPage() {
  const navigate = useNavigate()

  const [rewardState, setRewardState] =
    useState<RewardState>({ status: 'loading' })

  const [retry, setRetry] = useState(0)
  const [showRedeemInfo, setShowRedeemInfo] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    async function loadRewardBalance() {
      try {
        const result = await fetchRewardBalance(
          controller.signal,
        )

        if (controller.signal.aborted) return

        setRewardState({
          status: 'ready',
          data: result,
        })
      } catch (error) {
        if (controller.signal.aborted) return

        if (error instanceof AuthExpiredError) {
          navigate('/login', {
            replace: true,
            state: {
              from: '/contribute',
            },
          })
          return
        }

        setRewardState({
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Không tải được điểm thưởng.',
        })
      }
    }

    void loadRewardBalance()

    return () => controller.abort()
  }, [retry, navigate])

  function reloadRewards() {
    setRewardState({ status: 'loading' })
    setRetry((value) => value + 1)
  }

  const reward =
    rewardState.status === 'ready'
      ? rewardState.data
      : null

  return (
    <AppScreen activeNavigation="profile">
      <div className="contribution-page">
        <header className="contribution-header">
          <button
            className="contribution-back"
            type="button"
            aria-label="Quay lại tài khoản"
            onClick={() => navigate('/settings')}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Đóng góp dữ liệu</h1>
        </header>

        <section className="contribution-intro">
          <h2>Cùng xây dựng SignBridge tốt hơn</h2>

          <p>
            Đóng góp video ký hiệu và hỗ trợ đánh giá
            để cải thiện dữ liệu Ngôn ngữ ký hiệu Việt Nam.
          </p>
        </section>

        <section
          className="contribution-reward-card"
          aria-label="Quy tắc thưởng đóng góp trong pilot"
        >
          <div className="contribution-reward-card__top">
            <span>
              <Star
                size={17}
                fill="currentColor"
                aria-hidden="true"
              />
              Thưởng đóng góp
            </span>

            <strong>Quy tắc pilot</strong>
          </div>

          <p>
            Nhận điểm khi video được đội kiểm duyệt
            chất lượng (QA) chấp nhận.
          </p>

          <p>
            Trong cấu hình pilot dự kiến:
            {' '}
            <strong>
              {POINTS_PER_ACCEPTED_VIDEO} điểm
            </strong>
            {' '}cho mỗi video đủ điều kiện,
            tối đa{' '}
            <strong>{PILOT_ACCEPTED_LIMIT} video</strong>
            {' '}được tính thưởng.
          </p>

          {reward && (
            <p>
              Cần{' '}
              <strong>{reward.redeemCost} điểm</strong>
              {' '}để đổi{' '}
              <strong>
                {reward.rewardProDays} ngày Reward Pro
              </strong>
              .
            </p>
          )}

          <p>
            Điểm và quyền lợi thực tế được xác định
            theo dữ liệu từ máy chủ.
          </p>
        </section>

        <section
          className="contribution-intro"
          aria-label="Điểm đóng góp của bạn"
          aria-busy={rewardState.status === 'loading'}
        >
          <h2>Điểm của bạn</h2>

          {rewardState.status === 'loading' && (
            <AsyncState
              kind="loading"
              title="Đang tải điểm thưởng…"
            />
          )}

          {rewardState.status === 'error' && (
            <AsyncState
              kind="error"
              title="Không tải được điểm thưởng"
              description={rewardState.message}
              action={{
                label: 'Thử lại',
                onClick: reloadRewards,
              }}
            />
          )}

          {reward && (
            <>
              <p>
                <strong
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                  }}
                >
                  {reward.points.toLocaleString('vi-VN')}
                </strong>
                {' '}điểm khả dụng
              </p>

              <p>
                Mốc đổi Reward Pro:{' '}
                <strong>{reward.redeemCost} điểm</strong>
              </p>

              {reward.points >= reward.redeemCost ? (
                <p>
                  Bạn đã đủ điểm để đổi Reward Pro.
                  Chức năng đổi điểm sẽ được tích hợp
                  ở bước tiếp theo.
                </p>
              ) : (
                <p>
                  Cần thêm{' '}
                  <strong>
                    {(
                      reward.redeemCost - reward.points
                    ).toLocaleString('vi-VN')}
                    {' '}điểm
                  </strong>
                  {' '}để đủ điều kiện đổi.
                </p>
              )}

              {reward.rewardProUntil && (
                <p>
                  Reward Pro hiện được ghi nhận đến:{' '}
                  <strong>
                    {new Date(
                      reward.rewardProUntil,
                    ).toLocaleString('vi-VN')}
                  </strong>
                </p>
              )}

              <button
                className="contribution-secondary-button"
                type="button"
                onClick={reloadRewards}
              >
                Cập nhật điểm
              </button>
              
              {reward.points >= reward.redeemCost && (
                <button
                  className="contribution-primary-button"
                  type="button"
                  onClick={() => setShowRedeemInfo(true)}
                  style={{ marginLeft: 8, marginTop: 8 }}
                >
                  Xem điều kiện đổi điểm
                </button>
              )}

            </>
          )}
        </section>
        {reward && (
          <RewardHistory items={reward.history} />
        )}

        <section
          className="contribution-actions"
          aria-label="Hình thức đóng góp"
        >
          <Link
            className={
              'contribution-action-card ' +
              'contribution-action-card--primary'
            }
            to="/contribute/record"
          >
            <span className="contribution-action-card__icon">
              <Video size={22} aria-hidden="true" />
            </span>

            <span className="contribution-action-card__content">
              <strong>Quay video</strong>

              <small>
                Ghi lại ký hiệu và xem trước video
                trước khi gửi đóng góp.
              </small>
            </span>

            <ChevronRight size={20} aria-hidden="true" />
          </Link>

          <Link
            className="contribution-action-card"
            to="/contribute/review"
          >
            <span className="contribution-action-card__icon">
              <ClipboardCheck size={22} aria-hidden="true" />
            </span>

            <span className="contribution-action-card__content">
              <strong>Đánh giá video</strong>

              <small>
                Gửi nhận xét về chất lượng và nội dung
                ký hiệu trong video.
              </small>
            </span>

            <ChevronRight size={20} aria-hidden="true" />
          </Link>
        </section>

        <section className="contribution-secondary">
          <Link
            className="contribution-history-link"
            to="/contribute/history"
          >
            <span className="contribution-history-link__icon">
              <History size={18} aria-hidden="true" />
            </span>

            <span>
              <strong>Đóng góp của tôi</strong>
              <small>
                Theo dõi trạng thái video đã gửi
              </small>
            </span>

            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        </section>
      </div>
      
      {reward && showRedeemInfo && (
        <RewardRedeemDialog
          reward={reward}
          onClose={() => setShowRedeemInfo(false)}
        />
      )}

    </AppScreen>
  )
}
