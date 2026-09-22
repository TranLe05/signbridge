import {
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  History,
  Star,
  Video,
} from 'lucide-react'
import {
  Link,
  useNavigate,
} from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../contribution.css'

const CONTRIBUTION_POINTS = 32
const PRO_REWARD_POINTS = 50

export function ContributionHubPage() {
  const navigate = useNavigate()

  const remainingPoints =
    PRO_REWARD_POINTS - CONTRIBUTION_POINTS

  const progress =
    (CONTRIBUTION_POINTS /
      PRO_REWARD_POINTS) *
    100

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
            <ChevronLeft
              size={22}
              strokeWidth={2.4}
            />
          </button>

          <h1>Đóng góp dữ liệu</h1>
        </header>

        <section className="contribution-intro">
          <h2>
            Cùng xây dựng SignBridge tốt hơn
          </h2>

          <p>
            Đóng góp của bạn giúp cải thiện bộ dữ
            liệu Ngôn ngữ ký hiệu Việt Nam.
          </p>
        </section>

        <section
          className="contribution-reward-card"
          aria-label="Điểm đóng góp"
        >
          <div className="contribution-reward-card__top">
            <span>
              <Star
                size={17}
                fill="currentColor"
              />
              {CONTRIBUTION_POINTS} điểm
            </span>

            <strong>
              {CONTRIBUTION_POINTS}/
              {PRO_REWARD_POINTS}
            </strong>
          </div>

          <div className="contribution-progress">
            <span
              style={{
                width: `${progress}%`,
              }}
            />
          </div>

          <p>
            Còn <strong>{remainingPoints} điểm</strong>{' '}
            để nhận 30 ngày SignBridge Pro.
          </p>
        </section>

        <section
          className="contribution-actions"
          aria-label="Hình thức đóng góp"
        >
          <Link
            className="contribution-action-card contribution-action-card--primary"
            to="/contribute/record"
          >
            <span className="contribution-action-card__icon">
              <Video size={22} />
            </span>

            <span className="contribution-action-card__content">
              <strong>Quay video</strong>

              <small>
                Đóng góp một ký hiệu hoặc cụm từ
                mới cho bộ dữ liệu.
              </small>
            </span>

            <ChevronRight size={20} />
          </Link>

          <Link
            className="contribution-action-card"
            to="/contribute/review"
          >
            <span className="contribution-action-card__icon">
              <ClipboardCheck size={22} />
            </span>

            <span className="contribution-action-card__content">
              <strong>Đánh giá video</strong>

              <small>
                Giúp xác minh chất lượng và ý nghĩa
                dữ liệu của cộng đồng.
              </small>
            </span>

            <ChevronRight size={20} />
          </Link>
        </section>

        <section className="contribution-secondary">
          <Link
            className="contribution-history-link"
            to="/contribute/history"
          >
            <span className="contribution-history-link__icon">
              <History size={18} />
            </span>

            <span>
              <strong>Đóng góp của tôi</strong>

              <small>
                Theo dõi trạng thái video đã gửi
              </small>
            </span>

            <ChevronRight size={18} />
          </Link>
        </section>
      </div>
    </AppScreen>
  )
}