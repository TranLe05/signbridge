import {
  ArrowRight,
  BookOpen,
  Camera,
  CheckCircle2,
  MessageSquareText,
} from 'lucide-react'

import { SectionHeading } from '../../../components/ui/SectionHeading'
import './ExperienceSection.css'

const tasks = [
  {
    number: '01',
    icon: Camera,
    title: 'Thử luồng nhận diện',
    description:
      'Mở Camera và tìm cách bắt đầu quá trình nhận diện ký hiệu.',
    href: 'https://app.signbridge.id.vn/camera',
    action: 'Mở Camera',
  },
  {
    number: '02',
    icon: MessageSquareText,
    title: 'Chuyển văn bản thành ký hiệu',
    description:
      'Nhập câu “Xin chào, rất vui được gặp bạn” và chuyển thành ký hiệu.',
    href: 'https://app.signbridge.id.vn/text-to-sign',
    action: 'Nhập văn bản',
  },
  {
    number: '03',
    icon: BookOpen,
    title: 'Tra cứu từ điển',
    description:
      'Tìm ký hiệu “Xin chào” và xem phần hướng dẫn thực hiện.',
    href: 'https://app.signbridge.id.vn/dictionary',
    action: 'Mở từ điển',
  },
]

export function ExperienceSection() {
  return (
    <section className="experience-section" id="experience">
      <div className="site-container">
        <div className="experience-section__header">
          <SectionHeading
            align="left"
            eyebrow="Trải nghiệm giao diện"
            title="Ba nhiệm vụ để khám phá SignBridge"
            description="Hãy thử các luồng chính như một người dùng thực tế. Những khó khăn bạn gặp phải sẽ giúp nhóm cải thiện sản phẩm chính xác hơn."
          />

          <div className="experience-section__duration">
            <span>Khoảng</span>
            <strong>3–5 phút</strong>
          </div>
        </div>

        <div className="experience-section__content">
          <div className="experience-section__tasks">
            {tasks.map((task) => {
              const Icon = task.icon

              return (
                <article className="experience-task" key={task.number}>
                  <span className="experience-task__number">
                    {task.number}
                  </span>

                  <span className="experience-task__icon">
                    <Icon size={23} strokeWidth={1.8} />
                  </span>

                  <div className="experience-task__content">
                    <h3>{task.title}</h3>
                    <p>{task.description}</p>
                  </div>

                  <a className="experience-task__link" href={task.href}>
                    {task.action}
                    <ArrowRight size={17} />
                  </a>
                </article>
              )
            })}
          </div>

          <aside className="experience-guide">
            <span className="experience-guide__label">
              Hướng dẫn thử nghiệm
            </span>

            <h3>Không cần cài đặt để xem giao diện</h3>

            <p>
              Bản web giúp người dùng iPhone, Android và máy tính cùng thử
              luồng giao diện trước khi ứng dụng hoàn thiện.
            </p>

            <ul>
              <li>
                <CheckCircle2 size={19} />
                Thử đủ ba nhiệm vụ
              </li>

              <li>
                <CheckCircle2 size={19} />
                Ghi lại bước khiến bạn bối rối
              </li>

              <li>
                <CheckCircle2 size={19} />
                Gửi góp ý sau khi trải nghiệm
              </li>
            </ul>

            <a
              className="experience-guide__button"
              href="https://app.signbridge.id.vn/login"
            >
              Bắt đầu trải nghiệm
              <ArrowRight size={19} />
            </a>

            <small>
              Đây là bản MVP giao diện. Một số nút và chức năng xử lý dữ liệu
              chưa hoạt động hoàn chỉnh.
            </small>
          </aside>
        </div>
      </div>
    </section>
  )
}