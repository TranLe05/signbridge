import {
  ArrowRight,
  Mail,
  MessageCircleMore,
  MonitorSmartphone,
} from 'lucide-react'

import { SectionHeading } from '../../../components/ui/SectionHeading'
import './ContactSection.css'

export function ContactSection() {
  const contactEmail = import.meta.env.VITE_CONTACT_EMAIL as
    | string
    | undefined

  return (
    <section className="contact-section" id="contact">
      <div className="site-container contact-section__container">
        <SectionHeading
          align="left"
          eyebrow="Kết nối với SignBridge"
          title="Bạn có câu hỏi hoặc muốn đồng hành cùng dự án?"
          description="Nhóm mong muốn kết nối với người trải nghiệm, cộng đồng ngôn ngữ ký hiệu, trường học và các đơn vị quan tâm đến khả năng tiếp cận."
        />

        <div className="contact-section__grid">
          <article className="contact-card">
            <span className="contact-card__icon">
              <Mail size={23} />
            </span>

            <div>
              <h3>Email liên hệ</h3>
              <p>
                Dành cho câu hỏi, đề xuất hợp tác và trao đổi liên quan đến
                SignBridge.
              </p>
            </div>

            {contactEmail ? (
              <a href={`mailto:${contactEmail}`}>
                {contactEmail}
                <ArrowRight size={17} />
              </a>
            ) : (
              <span className="contact-card__pending">
                Địa chỉ email đang được cập nhật
              </span>
            )}
          </article>

          <article className="contact-card">
            <span className="contact-card__icon">
              <MessageCircleMore size={23} />
            </span>

            <div>
              <h3>Gửi phản hồi sản phẩm</h3>
              <p>
                Chia sẻ trải nghiệm sau khi thử các luồng Camera, Văn bản và Từ
                điển.
              </p>
            </div>

            <a href="#feedback">
              Đi đến phần phản hồi
              <ArrowRight size={17} />
            </a>
          </article>

          <article className="contact-card">
            <span className="contact-card__icon">
              <MonitorSmartphone size={23} />
            </span>

            <div>
              <h3>Nền tảng SignBridge</h3>
              <p>
                Sử dụng SignBridge trên Web App hoặc cài đặt ứng dụng
                Android để truy cập các chức năng của nền tảng.
              </p>
            </div>

            <a
              href="https://app.signbridge.id.vn/login"
              target="_blank"
              rel="noopener noreferrer"
            >
              Mở SignBridge
              <ArrowRight size={17} />
            </a>
          </article>
        </div>
      </div>
    </section>
  )
}