import { useRef, useState } from 'react'
import {
  ChevronLeft,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../avatar-player.css'

const signs = ['Xin chào', 'vui', 'được', 'gặp', 'bạn']
const speeds = [0.5, 1, 1.5]

interface AvatarLocationState {
  text?: string
}

export function AvatarPlayerPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const playerRef = useRef<HTMLElement>(null)

  const locationState =
    location.state as AvatarLocationState | null

  const sourceText =
    locationState?.text ??
    'Xin chào, rất vui được gặp bạn.'

  const [currentIndex, setCurrentIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [speedIndex, setSpeedIndex] = useState(1)

  function handlePrevious() {
    setCurrentIndex((currentValue) =>
      currentValue === 0
        ? signs.length - 1
        : currentValue - 1,
    )
  }

  function handleNext() {
    setCurrentIndex((currentValue) =>
      currentValue === signs.length - 1
        ? 0
        : currentValue + 1,
    )
  }

  function handleReset() {
    setCurrentIndex(0)
    setIsPlaying(false)
  }

  function handleSpeedChange() {
    setSpeedIndex((currentValue) =>
      currentValue === speeds.length - 1
        ? 0
        : currentValue + 1,
    )
  }

  async function handleFullscreen() {
    if (playerRef.current?.requestFullscreen) {
      await playerRef.current.requestFullscreen()
    }
  }

  function returnToEditor() {
    navigate('/text-to-sign', {
      state: { text: sourceText },
    })
  }

  return (
    <AppScreen activeNavigation="home">
      <div className="avatar-page">
        <header className="avatar-header">
          <button
            className="avatar-back-button"
            type="button"
            aria-label="Quay lại màn nhập văn bản"
            onClick={returnToEditor}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Avatar ký hiệu</h1>
        </header>

        <div className="avatar-summary">
          <span>5 ký hiệu</span>
          <span>·</span>
          <span>1 chưa hỗ trợ</span>
        </div>

        <section
          ref={playerRef}
          className="avatar-stage"
          aria-label="Trình phát avatar 3D"
        >
          <span className="avatar-stage__label">
            3D AVATAR
          </span>

          <div
            className="avatar-placeholder"
            aria-hidden="true"
          >
            <span className="avatar-placeholder__outer" />
            <span className="avatar-placeholder__inner" />
          </div>

          <strong>{signs[currentIndex]}</strong>

          <span className="avatar-progress">
            {currentIndex + 1} / {signs.length}
          </span>
        </section>

        <div
          className="avatar-controls"
          aria-label="Điều khiển avatar"
        >
          <button
            type="button"
            aria-label="Phát lại từ đầu"
            onClick={handleReset}
          >
            <RotateCcw size={18} />
          </button>

          <button
            type="button"
            aria-label="Ký hiệu trước"
            onClick={handlePrevious}
          >
            <SkipBack size={18} fill="currentColor" />
          </button>

          <button
            className="avatar-controls__play"
            type="button"
            aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
            onClick={() =>
              setIsPlaying((currentValue) => !currentValue)
            }
          >
            {isPlaying ? (
              <Pause size={19} fill="currentColor" />
            ) : (
              <Play size={19} fill="currentColor" />
            )}
          </button>

          <button
            type="button"
            aria-label="Ký hiệu tiếp theo"
            onClick={handleNext}
          >
            <SkipForward size={18} fill="currentColor" />
          </button>

          <button
            className="avatar-speed-button"
            type="button"
            aria-label="Thay đổi tốc độ phát"
            onClick={handleSpeedChange}
          >
            {speeds[speedIndex]}×
          </button>

          <button
            type="button"
            aria-label="Toàn màn hình"
            onClick={handleFullscreen}
          >
            <Maximize2 size={17} />
          </button>
        </div>

        <p className="avatar-unsupported-note">
          “rất” chưa có chuyển động và sẽ được bỏ qua.
        </p>

        <button
          className="avatar-edit-button"
          type="button"
          onClick={returnToEditor}
        >
          Chỉnh sửa văn bản
        </button>
      </div>
    </AppScreen>
  )
}