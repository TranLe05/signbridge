
import {
  ArrowRight,
  BookOpen,
  Camera,
  Home,
  MessageSquareText,
  UserRound,
} from 'lucide-react'

import signBridgeLogo from '../../../assets/branding/signbridge-logo.png'
import './HeroSection.css'

export function HeroSection() {
  return (
    <section className="hero-section" id="home">
      <div className="site-container hero-section__grid">
        <div className="hero-section__content">
          <div className="hero-section__badge">
            <span />
            SignBridge đang trong giai đoạn MVP
          </div>

          <h1>
            Giao tiếp không còn <strong>khoảng cách</strong>
          </h1>

          <p className="hero-section__description">
            SignBridge hỗ trợ chuyển đổi giữa ngôn ngữ ký hiệu và văn bản,
            giúp cộng đồng giao tiếp thuận tiện hơn trong đời sống hằng ngày.
          </p>

          <div className="hero-section__actions">
            <a
              className="hero-section__primary-button"
              href="https://app.signbridge.id.vn/login"
              target="_blank"
              rel="noopener noreferrer"
            >
              Trải nghiệm App
              <ArrowRight size={19} />
            </a>

            <a
              className="hero-section__secondary-button"
              href="#features"
            >
              Tìm hiểu sản phẩm
            </a>
          </div>

          <p className="hero-section__notice">
            SignBridge đang trong giai đoạn MVP, với ứng dụng đã được kết nối
            Backend. Một số chức năng nhận diện AI và biểu diễn ký hiệu qua
            avatar đang tiếp tục được hoàn thiện.
          </p>
        </div>

        <div className="hero-section__visual" aria-label="Giao diện SignBridge">
          <div className="phone-preview">
            <div className="phone-preview__speaker" />

            <div className="phone-preview__screen">
              <div className="phone-preview__status">
                <span>9:41</span>
                <span>● ● ●</span>
              </div>

              <div className="phone-preview__brand">
                <img src={signBridgeLogo} alt="" />
              </div>

              <div className="phone-preview__welcome">
                <span>Xin chào, Anh Thư 👋</span>
                <h2>Bạn muốn giao tiếp theo cách nào?</h2>
              </div>

              <div className="phone-preview__options">
                <article className="phone-option phone-option--primary">
                  <div className="phone-option__icon">
                    <Camera size={21} />
                  </div>

                  <div>
                    <h3>Ký hiệu → Văn bản</h3>
                    <p>Mở camera và thực hiện ký hiệu.</p>
                  </div>

                  <span className="phone-option__action">
                    Mở Camera
                  </span>
                </article>

                <article className="phone-option">
                  <div className="phone-option__icon">
                    <MessageSquareText size={21} />
                  </div>

                  <div>
                    <h3>Văn bản → Ký hiệu</h3>
                    <p>Nhập câu và xem avatar biểu diễn.</p>
                  </div>
                </article>

                <article className="phone-option">
                  <div className="phone-option__icon">
                    <BookOpen size={21} />
                  </div>

                  <div>
                    <h3>Từ điển ký hiệu</h3>
                    <p>Tra cứu từ và xem chuyển động.</p>
                  </div>
                </article>
              </div>

              <nav
                className="phone-preview__navigation"
                aria-label="Mô phỏng thanh điều hướng ứng dụng"
              >
                <span className="phone-preview__nav-item phone-preview__nav-item--active">
                  <Home size={17} />
                  Trang chủ
                </span>

                <span className="phone-preview__nav-item">
                  <Camera size={17} />
                  Camera
                </span>

                <span className="phone-preview__nav-item">
                  <BookOpen size={17} />
                  Từ điển
                </span>

                <span className="phone-preview__nav-item">
                  <UserRound size={17} />
                  Tài khoản
                </span>
              </nav>
            </div>
          </div>

          <div className="hero-section__floating-card hero-section__floating-card--top">
            <span className="hero-section__floating-icon">
              <Camera size={18} />
            </span>

            <div>
              <strong>Ký hiệu → Văn bản</strong>
              <small>Luồng nhận diện trực quan</small>
            </div>
          </div>

          <div className="hero-section__floating-card hero-section__floating-card--bottom">
            <span className="hero-section__floating-dot" />

            <div>
              <strong>Ứng dụng SignBridge</strong>
              <small>Web App và Android</small>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
