import { Link } from 'react-router-dom'

export function MarketingFooter() {
  return (
    <footer
      className="marketing-footer"
      id="lien-he"
    >
      <div className="marketing-footer__inner">
        <div>
          <strong>SignBridge</strong>

          <p>
            Giao tiếp không còn khoảng cách.
          </p>
        </div>

        <nav aria-label="Điều hướng cuối trang">
          <a href="/#gioi-thieu">
            Trang chủ
          </a>

          <a href="/#chuc-nang">
            Chức năng
          </a>

          <a href="/#feedback">
            Gửi phản hồi
          </a>

          <Link to="/login">
            Trải nghiệm
          </Link>
        </nav>
      </div>

      <div className="marketing-footer__copyright">
        © {new Date().getFullYear()} SignBridge.
        Phiên bản MVP đang thử nghiệm.
      </div>
    </footer>
  )
}