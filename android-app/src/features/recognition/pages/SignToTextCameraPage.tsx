import { useCallback } from 'react'
import { ChevronLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import type { Prediction, RecognitionState } from '../engine/types'
import { useSignRecognition } from '../useSignRecognition'

import '../recognition.css'

const STATE_TEXT: Record<RecognitionState, string> = {
  loading: 'Đang theo dõi chuyển động…',
  no_hand: 'Chưa thấy tay trong khung hình',
  idle: 'Hãy bắt đầu ký hiệu',
  low_confidence: 'Chưa chắc chắn, hãy ký lại chậm hơn',
  unknown: 'Chưa nhận ra ký hiệu này',
  recognized: 'Đã nhận diện',
  model_error: 'Có lỗi khi nhận diện, hãy thử lại',
}

export function SignToTextCameraPage() {
  const navigate = useNavigate()
  const onRecognized = useCallback(
    (prediction: Prediction) => navigate('/recognition-result', { state: { prediction } }),
    [navigate],
  )
  const { videoRef, status, state, message, start, stop } = useSignRecognition(onRecognized)
  const running = status === 'running'
  const devSource = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('source') : null

  const statusText =
    status === 'starting'
      ? 'Đang mở camera và tải mô hình…'
      : status === 'denied' || status === 'error'
        ? message
        : running
          ? STATE_TEXT[state ?? 'loading']
          : 'Sẵn sàng nhận diện'

  return (
    <AppScreen activeNavigation="camera">
      <div className="camera-page">
        <header className="camera-header">
          <button
            className="camera-back-button"
            type="button"
            aria-label="Quay lại trang chủ"
            onClick={() => {
              stop()
              navigate('/home')
            }}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Nhận diện ký hiệu</h1>
        </header>

        <div className={`recognition-status ${running ? 'is-active' : ''}`} role="status" aria-live="polite">
          <span className="recognition-status__dot" />
          <span>{statusText}</span>
        </div>

        <section className="camera-preview" aria-label="Khung xem trước camera">
          <video ref={videoRef} className="camera-video" playsInline muted aria-hidden="true" />
          <span className="camera-preview__label">{running ? 'CAMERA ĐANG BẬT' : 'CAMERA LIVE VIEW'}</span>

          <div className="camera-guide">
            <span className="camera-guide__corner camera-guide__corner--top-left" />
            <span className="camera-guide__corner camera-guide__corner--top-right" />
            <span className="camera-guide__corner camera-guide__corner--bottom-left" />
            <span className="camera-guide__corner camera-guide__corner--bottom-right" />

            <p>Đặt phần thân trên và hai tay trong khung hình</p>
          </div>

          <span className="camera-hold-hint">Giữ ký hiệu trong 2–3 giây</span>
        </section>

        <button
          className="camera-action-button"
          type="button"
          disabled={status === 'starting'}
          onClick={() => (running ? stop() : void start(devSource ?? undefined))}
        >
          {running ? 'Dừng nhận diện' : 'Bắt đầu nhận diện'}
        </button>

        <p className="camera-privacy-note">
          Camera xử lý trên thiết bị. Bạn có thể dừng bất cứ lúc nào.
        </p>
      </div>
    </AppScreen>
  )
}
