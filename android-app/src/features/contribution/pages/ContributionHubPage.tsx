import {
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  History,
  Star,
  Video,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../contribution.css'

const POINTS_PER_ACCEPTED_VIDEO = 10
const REWARD_POINTS = 50
const REWARD_PRO_DAYS = 30
const PILOT_ACCEPTED_LIMIT = 5

export function ContributionHubPage() {
  const navigate = useNavigate()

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
            Nhận <strong>{POINTS_PER_ACCEPTED_VIDEO} điểm</strong>{' '}
            cho mỗi video được đội kiểm duyệt chất lượng
            (QA) chấp nhận.
          </p>

          <p>
            <strong>{REWARD_POINTS} điểm</strong> đổi{' '}
            <strong>{REWARD_PRO_DAYS} ngày Reward Pro</strong>.
          </p>

          <p>
            Tối đa <strong>{PILOT_ACCEPTED_LIMIT} video</strong>{' '}
            được chấp nhận cho mỗi người trong pilot.
          </p>

          <p>
            Video đang chờ duyệt, bị từ chối hoặc trùng lặp
            không được cộng điểm.
          </p>
        </section>

        <section
          className="contribution-intro"
          aria-label="Điểm đóng góp của bạn"
        >
          <h2>Điểm của bạn</h2>
          <p>Chưa có dữ liệu điểm đóng góp.</p>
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
              <small>Theo dõi trạng thái video đã gửi</small>
            </span>

            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        </section>
      </div>
    </AppScreen>
  )
}