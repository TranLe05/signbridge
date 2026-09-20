import { useState } from 'react'
import {
  Camera,
  Captions,
  Cpu,
  Gauge,
  LogOut,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'

import '../settings.css'

const avatarSpeeds = [0.5, 1, 1.5]

const captionSizes = [
  'Mặc định',
  'Lớn',
  'Rất lớn',
]

export function SettingsPage() {
  const navigate = useNavigate()

  const [
    localProcessingEnabled,
    setLocalProcessingEnabled,
  ] = useState(true)

  const [
    avatarSpeedIndex,
    setAvatarSpeedIndex,
  ] = useState(1)

  const [
    captionSizeIndex,
    setCaptionSizeIndex,
  ] = useState(0)

  function changeAvatarSpeed() {
    setAvatarSpeedIndex((currentValue) =>
      currentValue === avatarSpeeds.length - 1
        ? 0
        : currentValue + 1,
    )
  }

  function changeCaptionSize() {
    setCaptionSizeIndex((currentValue) =>
      currentValue === captionSizes.length - 1
        ? 0
        : currentValue + 1,
    )
  }

  function handleLogout() {
    navigate('/login', {
      replace: true,
    })
  }

  return (
    <AppScreen activeNavigation="profile">
      <div className="settings-page">
        <header className="settings-header">
          <h1>Tài khoản &amp; Cài đặt</h1>
        </header>

        <section
          className="profile-card"
          aria-label="Thông tin tài khoản"
        >
          <div
            className="profile-avatar"
            aria-hidden="true"
          >
            AT
          </div>

          <div className="profile-information">
            <strong>Trịnh Thị Anh Thư</strong>
            <span>anhthu@example.com</span>
          </div>
        </section>

        <section
          className="settings-section"
          aria-labelledby="experience-title"
        >
          <h2 id="experience-title">
            Quyền và trải nghiệm
          </h2>

          <div className="settings-list">
            <div className="setting-item">
              <span
                className="setting-item__icon"
                aria-hidden="true"
              >
                <Camera size={19} />
              </span>

              <span className="setting-item__content">
                <strong>Quyền Camera</strong>
                <small>
                  Cần cho nhận diện ký hiệu
                </small>
              </span>

              <span className="setting-item__value setting-item__value--success">
                Đã cấp
              </span>
            </div>

            <button
              className="setting-item setting-item--button"
              type="button"
              onClick={() =>
                setLocalProcessingEnabled(
                  (currentValue) => !currentValue,
                )
              }
            >
              <span
                className="setting-item__icon"
                aria-hidden="true"
              >
                <Cpu size={19} />
              </span>

              <span className="setting-item__content">
                <strong>
                  Xử lý trên thiết bị
                </strong>

                <small>
                  Bảo vệ hình ảnh camera
                </small>
              </span>

              <span className="setting-item__value">
                {localProcessingEnabled
                  ? 'Bật'
                  : 'Tắt'}
              </span>
            </button>

            <button
              className="setting-item setting-item--button"
              type="button"
              onClick={changeAvatarSpeed}
            >
              <span
                className="setting-item__icon"
                aria-hidden="true"
              >
                <Gauge size={19} />
              </span>

              <span className="setting-item__content">
                <strong>Tốc độ Avatar</strong>

                <small>
                  Điều chỉnh tốc độ phát
                </small>
              </span>

              <span className="setting-item__value">
                {avatarSpeeds[avatarSpeedIndex]}×
              </span>
            </button>

            <button
              className="setting-item setting-item--button"
              type="button"
              onClick={changeCaptionSize}
            >
              <span
                className="setting-item__icon"
                aria-hidden="true"
              >
                <Captions size={19} />
              </span>

              <span className="setting-item__content">
                <strong>
                  Phụ đề và chữ lớn
                </strong>

                <small>
                  Tăng khả năng đọc
                </small>
              </span>

              <span className="setting-item__value">
                {captionSizes[captionSizeIndex]}
              </span>
            </button>
          </div>
        </section>

        <button
          className="logout-button"
          type="button"
          onClick={handleLogout}
        >
          <LogOut size={17} />
          <span>Đăng xuất</span>
        </button>
      </div>
    </AppScreen>
  )
}