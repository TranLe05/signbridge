import { useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../recognition.css'

export function SignToTextCameraPage() {
  const navigate = useNavigate()
  const [isRecognizing, setIsRecognizing] = useState(false)

  return (
    <AppScreen activeNavigation="camera">
      <div className="camera-page">
        <header className="camera-header">
          <button
            className="camera-back-button"
            type="button"
            aria-label="Quay lại trang chủ"
            onClick={() => navigate('/home')}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Nhận diện ký hiệu</h1>
        </header>

        <div
          className={`recognition-status ${
            isRecognizing ? 'is-active' : ''
          }`}
        >
          <span className="recognition-status__dot" />

          <span>
            {isRecognizing ? 'Đang nhận diện' : 'Sẵn sàng nhận diện'}
          </span>
        </div>

        <section
          className="camera-preview"
          aria-label="Khung xem trước camera"
        >
          <span className="camera-preview__label">
            CAMERA LIVE VIEW
          </span>

          <div className="camera-guide">
            <span className="camera-guide__corner camera-guide__corner--top-left" />
            <span className="camera-guide__corner camera-guide__corner--top-right" />
            <span className="camera-guide__corner camera-guide__corner--bottom-left" />
            <span className="camera-guide__corner camera-guide__corner--bottom-right" />

            <p>Đặt phần thân trên và hai tay trong khung hình</p>
          </div>

          <span className="camera-hold-hint">
            Giữ ký hiệu trong 2–3 giây
          </span>
        </section>

        <button
          className="camera-action-button"
          type="button"
          onClick={() =>
            setIsRecognizing((currentValue) => !currentValue)
          }
        >
          {isRecognizing ? 'Dừng nhận diện' : 'Bắt đầu nhận diện'}
        </button>

        <p className="camera-privacy-note">
          Camera xử lý trên thiết bị. Bạn có thể dừng bất cứ lúc nào.
        </p>
      </div>
    </AppScreen>
  )
}