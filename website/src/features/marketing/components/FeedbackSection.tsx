import {
  Clock3,
  ExternalLink,
  Gift,
  MessageCircleMore,
  ShieldCheck,
} from 'lucide-react'

import './FeedbackSection.css'

export function FeedbackSection() {
  const feedbackFormUrl = import.meta.env.VITE_FEEDBACK_FORM_URL as
    | string
    | undefined

  return (
    <section className="feedback-section" id="feedback">
      <div className="site-container feedback-section__container">
        <div className="feedback-section__content">
          <span className="feedback-section__eyebrow">
            SignBridge Early Tester
          </span>

          <h2>Cùng chúng tôi hoàn thiện SignBridge</h2>

          <p>
            Sau khi trải nghiệm các luồng chính, hãy chia sẻ bước khiến bạn
            thuận tiện hoặc bối rối. Mỗi phản hồi thực tế đều giúp nhóm ưu tiên
            đúng vấn đề cần cải thiện.
          </p>

          <div className="feedback-section__benefits">
            <div>
              <span>
                <Clock3 size={20} />
              </span>

              <div>
                <strong>Chỉ mất khoảng 2–4 phút</strong>
                <small>Bộ câu hỏi ngắn, tập trung vào trải nghiệm thực tế.</small>
              </div>
            </div>

            <div>
              <span>
                <Gift size={20} />
              </span>

              <div>
                <strong>Quyền trải nghiệm sớm</strong>
                <small>
                  Phản hồi hợp lệ có thể nhận 30 ngày trải nghiệm tính năng nâng
                  cao khi được phát hành.
                </small>
              </div>
            </div>

            <div>
              <span>
                <ShieldCheck size={20} />
              </span>

              <div>
                <strong>Tôn trọng quyền riêng tư</strong>
                <small>
                  Phản hồi chỉ được sử dụng để nghiên cứu và cải thiện sản phẩm.
                </small>
              </div>
            </div>
          </div>

          {feedbackFormUrl ? (
            <a
              className="feedback-section__button"
              href={feedbackFormUrl}
              target="_blank"
              rel="noreferrer"
            >
              Gửi phản hồi
              <ExternalLink size={18} />
            </a>
          ) : (
            <span
              className="feedback-section__button feedback-section__button--disabled"
              aria-disabled="true"
            >
              Google Form chưa được cấu hình
            </span>
          )}

          <small className="feedback-section__condition">
            Quyền lợi chỉ được kích hoạt khi tính năng nâng cao chính thức phát
            hành. Mỗi email chỉ nhận một quyền lợi và phản hồi phải đáp ứng điều
            kiện chương trình.
          </small>
        </div>

        <div className="feedback-card">
          <span className="feedback-card__icon">
            <MessageCircleMore size={28} />
          </span>

          <span className="feedback-card__label">Chúng tôi muốn biết</span>

          <h3>Điều gì khiến bạn dừng lại hoặc phải suy nghĩ?</h3>

          <div className="feedback-card__questions">
            <span>Bạn có hoàn thành được ba nhiệm vụ không?</span>
            <span>Bước nào khiến bạn bối rối nhất?</span>
            <span>Bạn mong đợi điều gì xảy ra tại bước đó?</span>
            <span>Chức năng nào hữu ích nhất với bạn?</span>
          </div>

          <p>
            Phản hồi cụ thể về một hành động có giá trị hơn lời nhận xét chung
            như “giao diện đẹp” hoặc “ứng dụng dễ dùng”.
          </p>
        </div>
      </div>
    </section>
  )
}