import {
  ChevronLeft,
  Circle,
  Play,
  RotateCcw,
  Square,
} from 'lucide-react'
import {
  useEffect,
  useState,
} from 'react'
import { useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../contribution.css'

type RecordingState =
  | 'idle'
  | 'recording'
  | 'recorded'

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60

  return `${minutes
    .toString()
    .padStart(2, '0')}:${remainingSeconds
    .toString()
    .padStart(2, '0')}`
}

export function RecordContributionPage() {
  const navigate = useNavigate()

  const [
    recordingState,
    setRecordingState,
  ] = useState<RecordingState>('idle')

  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    if (recordingState !== 'recording') {
      return
    }

    const timer = window.setInterval(() => {
      setSeconds((currentValue) => currentValue + 1)
    }, 1000)

    return () => {
      window.clearInterval(timer)
    }
  }, [recordingState])

  function startRecording() {
    setSeconds(0)
    setRecordingState('recording')
  }

  function stopRecording() {
    setRecordingState('recorded')
  }

  function recordAgain() {
    setSeconds(0)
    setRecordingState('idle')
  }

  function continueToSubmit() {
    navigate('/contribute/submit', {
      state: {
        recorded: true,
        duration: seconds,
      },
    })
  }

  return (
    <AppScreen
      activeNavigation="profile"
      showNavigation={false}
    >
      <div className="contribution-record-page">
        <header className="contribution-header">
          <button
            className="contribution-back"
            type="button"
            aria-label="Quay lại trang đóng góp"
            onClick={() => navigate('/contribute')}
          >
            <ChevronLeft
              size={22}
              strokeWidth={2.4}
            />
          </button>

          <h1>Quay video đóng góp</h1>
        </header>

        <section className="contribution-record-guide">
          <h2>Hướng dẫn quay</h2>

          <div className="contribution-guide-list">
            <span>
              Giữ phần thân trên và hai tay trong khung hình
            </span>

            <span>
              Đảm bảo khuôn mặt và bàn tay đủ sáng
            </span>

            <span>
              Không để người khác xuất hiện trong video
            </span>

            <span>
              Thực hiện ký hiệu rõ ràng và tự nhiên
            </span>
          </div>
        </section>

        <section
          className={`contribution-camera-preview ${
            recordingState === 'recording'
              ? 'is-recording'
              : ''
          }`}
          aria-label="Khung quay video đóng góp"
        >
          <div className="contribution-camera-top">
            {recordingState === 'recording' ? (
              <span className="contribution-record-status">
                <span />
                REC
              </span>
            ) : (
              <span>CAMERA PREVIEW</span>
            )}

            <strong>
              {formatDuration(seconds)}
            </strong>
          </div>

          <div className="contribution-body-guide">
            <span className="contribution-body-guide__corner contribution-body-guide__corner--top-left" />
            <span className="contribution-body-guide__corner contribution-body-guide__corner--top-right" />
            <span className="contribution-body-guide__corner contribution-body-guide__corner--bottom-left" />
            <span className="contribution-body-guide__corner contribution-body-guide__corner--bottom-right" />

            <p>
              Đặt phần thân trên và hai tay trong khung
            </p>
          </div>

          {recordingState === 'recorded' && (
            <div className="contribution-recorded-overlay">
              <Play
                size={24}
                fill="currentColor"
              />

              <span>Xem lại video</span>
            </div>
          )}
        </section>

        {recordingState === 'idle' && (
          <button
            className="contribution-record-main-button"
            type="button"
            onClick={startRecording}
          >
            <Circle
              size={18}
              fill="currentColor"
            />

            <span>Bắt đầu quay</span>
          </button>
        )}

        {recordingState === 'recording' && (
          <button
            className="contribution-record-main-button contribution-record-main-button--stop"
            type="button"
            onClick={stopRecording}
          >
            <Square
              size={17}
              fill="currentColor"
            />

            <span>Dừng quay</span>
          </button>
        )}

        {recordingState === 'recorded' && (
          <div className="contribution-record-actions">
            <button
              className="contribution-secondary-button"
              type="button"
              onClick={recordAgain}
            >
              <RotateCcw size={17} />
              <span>Quay lại</span>
            </button>

            <button
              className="contribution-primary-button"
              type="button"
              onClick={continueToSubmit}
            >
              Tiếp tục
            </button>
          </div>
        )}

        <p className="contribution-record-note">
          Video chỉ được gửi sau khi bạn xác nhận ở bước tiếp
          theo.
        </p>
      </div>
    </AppScreen>
  )
}