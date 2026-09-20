import { useState } from 'react'
import {
  ChevronLeft,
  Pause,
  Play,
} from 'lucide-react'
import {
  useNavigate,
  useParams,
} from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../sign-detail.css'

interface SignDetail {
  name: string
  topic: string
  level: string
  instruction: string
}

const signDetails: Record<string, SignDetail> = {
  'xin-chao': {
    name: 'Xin chào',
    topic: 'Chào hỏi',
    level: 'Cơ bản',
    instruction:
      'Giữ thân thẳng, đưa bàn tay lên ngang ngực và thực hiện chuyển động theo avatar.',
  },
  'cam-on': {
    name: 'Cảm ơn',
    topic: 'Lịch sự',
    level: 'Cơ bản',
    instruction:
      'Đặt các đầu ngón tay gần cằm, sau đó đưa bàn tay nhẹ nhàng ra phía trước.',
  },
  'giup-do': {
    name: 'Giúp đỡ',
    topic: 'Khẩn cấp',
    level: 'Hằng ngày',
    instruction:
      'Đặt một bàn tay phía dưới tay còn lại và nâng cả hai tay lên cùng lúc.',
  },
  'benh-vien': {
    name: 'Bệnh viện',
    topic: 'Y tế',
    level: 'Địa điểm',
    instruction:
      'Tạo hình chữ thập bằng hai ngón trỏ ở trước ngực và giữ động tác rõ ràng.',
  },
}

const fallbackDetail = signDetails['xin-chao']

export function SignDetailPage() {
  const navigate = useNavigate()
  const { slug = 'xin-chao' } = useParams()

  const detail =
    signDetails[slug] ?? fallbackDetail

  const [isPlaying, setIsPlaying] = useState(false)
  const [motionKey, setMotionKey] = useState(0)

  function handleReplay() {
    setMotionKey((currentValue) => currentValue + 1)
    setIsPlaying(true)
  }

  return (
    <AppScreen activeNavigation="dictionary">
      <div className="sign-detail-page">
        <header className="sign-detail-header">
          <button
            className="sign-detail-back"
            type="button"
            aria-label="Quay lại từ điển"
            onClick={() => navigate('/dictionary')}
          >
            <ChevronLeft
              size={22}
              strokeWidth={2.4}
            />
          </button>

          <h1>Chi tiết ký hiệu</h1>
        </header>

        <section
          className="motion-preview"
          aria-label={`Chuyển động ký hiệu ${detail.name}`}
        >
          <span className="motion-preview__label">
            MOTION PREVIEW
          </span>

          <div
            key={motionKey}
            className={`motion-placeholder ${
              isPlaying ? 'is-playing' : ''
            }`}
            aria-hidden="true"
          >
            <span className="motion-placeholder__outer" />
            <span className="motion-placeholder__inner" />
          </div>

          <button
            className="motion-play-button"
            type="button"
            onClick={() =>
              setIsPlaying(
                (currentValue) => !currentValue,
              )
            }
          >
            {isPlaying ? (
              <Pause
                size={16}
                fill="currentColor"
              />
            ) : (
              <Play
                size={16}
                fill="currentColor"
              />
            )}

            <span>
              {isPlaying
                ? 'Tạm dừng'
                : 'Phát chuyển động'}
            </span>
          </button>
        </section>

        <section className="sign-information">
          <h2>{detail.name}</h2>

          <div
            className="sign-tags"
            aria-label="Phân loại ký hiệu"
          >
            <span>{detail.topic}</span>
            <span>{detail.level}</span>
          </div>

          <div className="sign-instruction">
            <h3>Cách thực hiện</h3>
            <p>{detail.instruction}</p>
          </div>
        </section>

        <div className="sign-detail-actions">
          <button
            className="sign-recognition-button"
            type="button"
            onClick={() => navigate('/camera')}
          >
            Thử nhận diện ký hiệu này
          </button>

          <button
            className="sign-replay-button"
            type="button"
            onClick={handleReplay}
          >
            Phát lại
          </button>
        </div>
      </div>
    </AppScreen>
  )
}