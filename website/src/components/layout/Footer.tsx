import signBridgeLogo from '../../assets/branding/signbridge-logo.png'
import './Footer.css'

export function Footer() {
  const currentYear = new Date().getFullYear()

  return (
    <footer className="site-footer">
      <div className="site-container">
        <div className="site-footer__main">
          <div className="site-footer__brand">
            <a href="#home" aria-label="SignBridge - Trang chủ">
              <img src={signBridgeLogo} alt="SignBridge" />
            </a>

            <p>
              Giao tiếp không còn khoảng cách. Cùng xây dựng một trải nghiệm
              tiếp cận thuận tiện hơn cho cộng đồng.
            </p>
          </div>

          <div className="site-footer__links">
            <div>
              <strong>Khám phá</strong>
              <a href="#home">Trang chủ</a>
              <a href="#features">Chức năng</a>
              <a href="#download">Tải ứng dụng</a>
            </div>

            <div>
              <strong>Kết nối</strong>
              <a href="#feedback">Gửi phản hồi</a>
              <a href="#contact">Liên hệ</a>
              <a
                href="https://app.signbridge.id.vn/login"
                target="_blank"
                rel="noopener noreferrer"
              >
                Mở ứng dụng
              </a>
            </div>
          </div>
        </div>

        <div className="site-footer__bottom">
          <span>© {currentYear} SignBridge. All rights reserved.</span>
          <span>Sản phẩm hiện đang trong giai đoạn MVP.</span>
        </div>
      </div>
    </footer>
  )
}