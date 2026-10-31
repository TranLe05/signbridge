
import { ArrowUpRight, BellRing, Gift } from 'lucide-react'

import signBridgeLogo from '../../../assets/branding/signbridge-logo.png'
import './FanpageSection.css'

const FANPAGE_URL =
  'https://www.facebook.com/profile.php?id=61592879486067'

function FacebookIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M13.5 21v-8h2.7l.4-3.1h-3.1V8c0-.9.3-1.5 1.6-1.5H17V3.7c-.4-.1-1.3-.2-2.5-.2-2.6 0-4.3 1.6-4.3 4.5v1.9H7.5V13h2.7v8h3.3Z" />
    </svg>
  )
}

export function FanpageSection() {
  return (
    <section
      className="fanpage-section"
      id="fanpage"
      aria-labelledby="fanpage-title"
    >
      <div className="site-container">
        <div className="fanpage-section__card">
          <div className="fanpage-section__content">
            <span className="fanpage-section__eyebrow">
              <FacebookIcon size={16} />
              KẾT NỐI CÙNG SIGNBRIDGE
            </span>

            <h2 id="fanpage-title">
              Đừng bỏ lỡ tin mới từ SignBridge!
            </h2>

            <p className="fanpage-section__description">
              Theo dõi fanpage SignBridge để cập nhật
              thông tin sản phẩm, những tính năng mới
              và các chương trình ưu đãi khi được công bố.
            </p>

            <div className="fanpage-section__benefits">
              <span>
                <BellRing size={18} aria-hidden="true" />
                Thông báo và cập nhật mới
              </span>

              <span>
                <Gift size={18} aria-hidden="true" />
                Chương trình và ưu đãi
              </span>
            </div>

            <a
              className="fanpage-section__button"
              href={FANPAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Mở fanpage SignBridge trên Facebook trong tab mới"
            >
              <FacebookIcon size={20} />
              Theo dõi fanpage
              <ArrowUpRight size={18} aria-hidden="true" />
            </a>
          </div>

          <div
            className="fanpage-section__visual"
            aria-hidden="true"
          >
            <div className="fanpage-section__logo-card">
              <img src={signBridgeLogo} alt="" />

              <strong>SignBridge</strong>

              <span>Kết nối cộng đồng</span>
            </div>

            <div className="fanpage-section__facebook-icon">
              <FacebookIcon size={42} />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
