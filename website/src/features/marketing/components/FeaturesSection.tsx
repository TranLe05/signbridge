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
      'Mở camera, thực hiện ký hiệu và theo dõi kết quả nhận diện dưới dạng văn bản.',
    status: 'Demo luồng giao diện',
    href: 'https://app.signbridge.id.vn/camera',
    action: 'Thử giao diện Camera',
    className: 'feature-card--primary',
  },
  {
    icon: MessageSquareText,
    title: 'Văn bản → Ký hiệu',
    description:
      'Nhập nội dung tiếng Việt và xem chuỗi ký hiệu được trình bày qua avatar.',
    status: 'Avatar đang tích hợp',
    href: 'https://app.signbridge.id.vn/text-to-sign',
    action: 'Thử nhập văn bản',
    className: '',
  },
  {
    icon: BookOpen,
    title: 'Từ điển ký hiệu',
    description:
      'Tìm kiếm ký hiệu theo từ khóa, chủ đề và xem hướng dẫn thực hiện.',
    status: 'Bản mẫu tra cứu',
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
          title="Một cầu nối cho nhiều tình huống giao tiếp"
          description="SignBridge tập trung vào ba luồng chính, giúp người dùng nhận diện, trình bày và tra cứu ngôn ngữ ký hiệu thuận tiện hơn."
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
                    <Icon size={26} strokeWidth={1.8} />
                  </span>

                  <span className="feature-card__status">
                    {feature.status}
                  </span>
                </div>

                <div className="feature-card__content">
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </div>

                <a className="feature-card__link" href={feature.href}>
                  {feature.action}
                  <ArrowUpRight size={18} />
                </a>
              </article>
            )
          })}
        </div>

        <p className="features-section__disclaimer">
          Các liên kết trên dẫn đến bản trải nghiệm giao diện. Khả năng nhận
          diện ký hiệu và chuyển động avatar vẫn đang được phát triển.
        </p>
      </div>
    </section>
  )
}