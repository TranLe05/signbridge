
import {
  ArrowUpRight,
  BookOpen,
  Download,
  MonitorSmartphone,
  Smartphone,
} from 'lucide-react'

import './DownloadSection.css'

const WEB_APP_URL = 'https://app.signbridge.id.vn/login'

export function DownloadSection() {
  return (
    <section
      id="download"
      className="download-section"
      aria-labelledby="download-title"
    >
      <div className="site-container">
        <div className="download-section__heading">
          <span className="download-section__eyebrow">
            Tải ứng dụng
          </span>

          <h2 id="download-title">
            SignBridge — Sẵn sàng trên thiết bị của bạn
          </h2>

          <p>
            Sử dụng trực tiếp trên trình duyệt hoặc thêm
            SignBridge vào màn hình chính để truy cập
            thuận tiện hơn.
          </p>
        </div>

        <div className="download-section__grid">
          <article className="download-card">
            <span className="download-card__icon">
              <MonitorSmartphone size={27} />
            </span>

            <h3>Sử dụng Web App</h3>

            <p>
              Trải nghiệm SignBridge trên máy tính,
              Android hoặc iPhone mà không cần tải tệp.
            </p>

            <a
              className="download-card__button"
              href={WEB_APP_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Mở Web App
              <ArrowUpRight size={18} />
            </a>
          </article>

          <article className="download-card">
            <span className="download-card__icon">
              <Smartphone size={27} />
            </span>

            <h3>Thêm vào màn hình chính</h3>

            <p>
              Cài lối tắt SignBridge từ trình duyệt
              trên Android hoặc iPhone để mở ứng dụng
              nhanh hơn.
            </p>

            <a
              className="download-card__button"
              href="/huong-dan.html"
            >
              Hướng dẫn cài đặt
              <BookOpen size={18} />
            </a>
          </article>

          <article className="download-card">
            <span className="download-card__icon">
              <Download size={27} />
            </span>

            <h3>APK dành cho Android</h3>

            <p>
              Phiên bản APK sẽ được cung cấp tại đây
              khi có bản phát hành chính thức đã
              được kiểm tra.
            </p>

            <a
              className="download-card__button"
              href="/downloads/SignBridge-Android-v1.0.apk"
              download="SignBridge-Android-v1.0.apk"
            >
              <Download size={18} aria-hidden="true" />
              Tải APK cho Android
            </a>

            <a
              className="download-card__guide-link"
              href="/huong-dan.html"
            >
              Xem hướng dẫn tải APK
            </a>
          </article>
        </div>

        <div className="download-section__footer">
          <p>
            Web App và PWA cùng sử dụng SignBridge.
            Một số chức năng vẫn đang trong giai đoạn
            thử nghiệm và có thể cần kết nối Internet.
          </p>

          <a href="/huong-dan.html">
            Xem hướng dẫn sử dụng và cài đặt
            <ArrowUpRight size={17} />
          </a>
        </div>
      </div>
    </section>
  )
}
