
import {
  ArrowUpRight,
  BookOpen,
  Camera,
  MessageSquareText,
} from 'lucide-react'

import { SectionHeading } from '../../../components/ui/SectionHeading'
import './FeaturesSection.css'

const features = [
  {
    icon: Camera,
    title: 'Ký hiệu → Văn bản',
    description:
      'Sử dụng camera để nhận diện ngôn ngữ ký hiệu và hiển thị kết quả dưới dạng văn bản. Khả năng nhận diện đang tiếp tục được hoàn thiện.',
    status: 'Nhận diện ký hiệu',
    href: 'https://app.signbridge.id.vn/camera',
    action: 'Mở Camera',
    className: 'feature-card--primary',
  },
  {
    icon: MessageSquareText,
    title: 'Văn bản → Ký hiệu',
    description:
      'Nhập nội dung tiếng Việt để chuyển đổi thành ký hiệu và xem phần biểu diễn trực quan. Chức năng đang trong giai đoạn phát triển.',
    status: 'Chuyển đổi văn bản',
    href: 'https://app.signbridge.id.vn/text-to-sign',
    action: 'Mở chức năng',
    className: '',
  },
  {
    icon: BookOpen,
    title: 'Từ điển ký hiệu',
    description:
      'Tìm kiếm và tra cứu ngôn ngữ ký hiệu theo từ khóa, khám phá nội dung và hướng dẫn thực hiện các ký hiệu.',
    status: 'Tra cứu ký hiệu',
    href: 'https://app.signbridge.id.vn/dictionary',
    action: 'Mở từ điển',
    className: '',
  },
]

export function FeaturesSection() {
  return (
    <section className="features-section" id="features">
      <div className="site-container">
        <SectionHeading
          eyebrow="Chức năng nổi bật"
          title="Khám phá các chức năng của SignBridge"
          description="SignBridge kết hợp các công cụ nhận diện, chuyển đổi và tra cứu ngôn ngữ ký hiệu trên một nền tảng thống nhất."
        />

        <div className="features-section__grid">
          {features.map((feature) => {
            const Icon = feature.icon

            return (
              <article
                className={`feature-card ${feature.className}`}
                key={feature.title}
              >
                <div className="feature-card__top">
                  <span className="feature-card__icon">
                    <Icon
                      size={26}
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </span>

                  <span className="feature-card__status">
                    {feature.status}
                  </span>
                </div>

                <div className="feature-card__content">
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </div>

                <a
                  className="feature-card__link"
                  href={feature.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {feature.action}
                  <ArrowUpRight
                    size={18}
                    aria-hidden="true"
                  />
                </a>
              </article>
            )
          })}
        </div>

        <p className="features-section__disclaimer">
          Các chức năng được liên kết trực tiếp với ứng dụng
          SignBridge. Một số khả năng nhận diện bằng AI và
          biểu diễn ký hiệu đang tiếp tục được hoàn thiện.
        </p>
      </div>
    </section>
  )
}
