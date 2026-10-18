import { useEffect, useRef, useState } from 'react'
import {
  Camera,
  Captions,
  ChevronRight,
  Cpu,
  Gauge,
  HandHeart,
  Info,
  LogOut,
  ShieldCheck,
  Type,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import packageManifest from '../../../../package.json?raw'
import { AppScreen } from '../../../components/layout/AppScreen'
import {
  AuthExpiredError,
  getCurrentUser,
  logout,
} from '../../auth/auth.service'
import type { AuthUser } from '../../auth/auth.type'
import {
  ACCESSIBILITY_STORAGE_KEY,
  getAccessibilityFontSize,
  loadAccessibilityPreferences,
  saveAccessibilityPreferences,
  type AccessibilityPreferences,
} from '../accessibility.preferences'
import { EntitlementPanel } from '../components/EntitlementPanel'

import '../settings.css'

function readAppVersion(): string {
  try {
    const metadata: unknown = JSON.parse(packageManifest)

    if (
      typeof metadata === 'object' &&
      metadata !== null &&
      'version' in metadata &&
      typeof metadata.version === 'string' &&
      metadata.version.trim()
    ) {
      return metadata.version
    }
  } catch {
    // Dùng trạng thái chưa xác định nếu metadata không hợp lệ.
  }

  return 'Chưa xác định'
}

function getInitials(user: AuthUser): string {
  const name = user.displayName?.trim()

  if (!name) {
    return user.email.charAt(0).toLocaleUpperCase('vi-VN')
  }

  return name
    .split(/\s+/)
    .slice(-2)
    .map((part) => Array.from(part)[0] ?? '')
    .join('')
    .toLocaleUpperCase('vi-VN')
}

const APP_VERSION = readAppVersion()

export function SettingsPage() {
  const navigate = useNavigate()

  const [user, setUser] = useState<AuthUser | null>(null)
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileError, setProfileError] = useState('')
  const [profileRetry, setProfileRetry] = useState(0)

  const [preferences, setPreferences] =
    useState(loadAccessibilityPreferences)
  const [preferencesError, setPreferencesError] = useState('')

  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  const mountedRef = useRef(false)
  const logoutBusyRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    let active = true

    setProfileLoading(true)
    setProfileError('')
    setUser(null)

    async function loadProfile() {
      try {
        const currentUser = await getCurrentUser()

        if (!active) return

        setUser(currentUser)
      } catch (error) {
        if (!active) return

        if (error instanceof AuthExpiredError) {
          navigate('/login', { replace: true })
          return
        }

        setProfileError(
          'Không tải được thông tin tài khoản. Vui lòng thử lại.',
        )
      } finally {
        if (active) setProfileLoading(false)
      }
    }

    void loadProfile()

    return () => {
      active = false
    }
  }, [profileRetry, navigate])

  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (
        event.key === ACCESSIBILITY_STORAGE_KEY ||
        event.key === null
      ) {
        setPreferences(loadAccessibilityPreferences())
        setPreferencesError('')
      }
    }

    window.addEventListener('storage', handleStorage)

    return () => {
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  function updatePreferences(next: AccessibilityPreferences) {
    try {
      saveAccessibilityPreferences(next)
      setPreferences(next)
      setPreferencesError('')
    } catch {
      setPreferencesError(
        'Trình duyệt không lưu được cài đặt. ' +
          'Vui lòng kiểm tra quyền lưu trữ rồi thử lại.',
      )
    }
  }

  async function handleLogout() {
    if (logoutBusyRef.current) return

    logoutBusyRef.current = true
    setLoggingOut(true)
    setLogoutError('')

    try {
      await logout()

      if (mountedRef.current) {
        navigate('/login', { replace: true })
      }
    } catch (error) {
      if (!mountedRef.current) return

      if (error instanceof AuthExpiredError) {
        navigate('/login', { replace: true })
        return
      }

      setLogoutError(
        'Chưa đăng xuất được. Vui lòng kiểm tra kết nối và thử lại.',
      )
    } finally {
      logoutBusyRef.current = false

      if (mountedRef.current) setLoggingOut(false)
    }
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
          aria-busy={profileLoading}
        >
          {profileLoading ? (
            <p role="status">Đang tải tài khoản…</p>
          ) : profileError ? (
            <div>
              <p role="alert">{profileError}</p>

              <button
                className="logout-button"
                type="button"
                disabled={loggingOut}
                onClick={() => setProfileRetry((value) => value + 1)}
              >
                Thử tải lại
              </button>
            </div>
          ) : user ? (
            <>
              <div className="profile-avatar" aria-hidden="true">
                {getInitials(user)}
              </div>

              <div className="profile-information">
                <strong>
                  {user.displayName?.trim() || user.email}
                </strong>
                <span>{user.email}</span>
                <span>
                  {user.emailVerified
                    ? 'Email đã xác thực'
                    : 'Email chưa xác thực'}
                </span>
              </div>
            </>
          ) : (
            <p>Chưa có thông tin tài khoản.</p>
          )}
        </section>

        <section
          className="settings-section"
          aria-labelledby="experience-title"
        >
          <h2 id="experience-title">Quyền và trải nghiệm</h2>

          <div className="settings-list">
            <div className="setting-item">
              <span className="setting-item__icon" aria-hidden="true">
                <Camera size={19} />
              </span>
              <span className="setting-item__content">
                <strong>Quyền camera</strong>
                <small>Được hỏi khi bạn mở camera</small>
              </span>
              <span className="setting-item__value">
                Chưa kiểm tra
              </span>
            </div>

            <div className="setting-item">
              <span className="setting-item__icon" aria-hidden="true">
                <Cpu size={19} />
              </span>
              <span className="setting-item__content">
                <strong>Chế độ xử lý nhận diện</strong>
                <small>Phụ thuộc mô hình được tích hợp</small>
              </span>
              <span className="setting-item__value">
                Chưa xác định
              </span>
            </div>
          </div>
        </section>

        <section
          className="settings-section"
          aria-labelledby="accessibility-title"
        >
          <h2 id="accessibility-title">Hiển thị và khả năng đọc</h2>

          <div className="settings-list">
            <button
              className="setting-item setting-item--button"
              type="button"
              aria-pressed={preferences.showCaptions}
              onClick={() =>
                updatePreferences({
                  ...preferences,
                  showCaptions: !preferences.showCaptions,
                })
              }
            >
              <span className="setting-item__icon" aria-hidden="true">
                <Captions size={19} />
              </span>
              <span className="setting-item__content">
                <strong>Hiển thị phụ đề</strong>
                <small>Lưu trên thiết bị đang dùng</small>
              </span>
              <span className="setting-item__value">
                {preferences.showCaptions ? 'Bật' : 'Tắt'}
              </span>
            </button>

            <div className="setting-item">
              <span className="setting-item__icon" aria-hidden="true">
                <Type size={19} />
              </span>
              <label
                className="setting-item__content"
                htmlFor="settings-text-size"
              >
                <strong>Cỡ chữ</strong>
                <small>Cỡ chữ nội dung và phụ đề</small>
              </label>
              <select
                id="settings-text-size"
                value={preferences.textSize}
                onChange={(event) => {
                  const value = event.target.value

                  if (
                    value === 'default' ||
                    value === 'large' ||
                    value === 'extra-large'
                  ) {
                    updatePreferences({
                      ...preferences,
                      textSize: value,
                    })
                  }
                }}
                style={{
                  maxWidth: 110,
                  minHeight: 36,
                  border: '1px solid #d7e3e0',
                  borderRadius: 8,
                  background: '#fff',
                  color: '#0c756b',
                }}
              >
                <option value="default">Mặc định</option>
                <option value="large">Lớn</option>
                <option value="extra-large">Rất lớn</option>
              </select>
            </div>

            <div className="setting-item">
              <span className="setting-item__icon" aria-hidden="true">
                <Gauge size={19} />
              </span>
              <label
                className="setting-item__content"
                htmlFor="settings-avatar-speed"
              >
                <strong>Tốc độ avatar</strong>
                <small>Tốc độ phát mặc định</small>
              </label>
              <select
                id="settings-avatar-speed"
                value={preferences.avatarSpeed}
                onChange={(event) => {
                  const value = Number(event.target.value)

                  if (value === 0.5 || value === 1 || value === 1.5) {
                    updatePreferences({
                      ...preferences,
                      avatarSpeed: value,
                    })
                  }
                }}
                style={{
                  minWidth: 76,
                  minHeight: 36,
                  border: '1px solid #d7e3e0',
                  borderRadius: 8,
                  background: '#fff',
                  color: '#0c756b',
                }}
              >
                <option value={0.5}>0.5×</option>
                <option value={1}>1×</option>
                <option value={1.5}>1.5×</option>
              </select>
            </div>
          </div>

          <p
            aria-label="Xem trước cỡ chữ"
            style={{
              padding: 12,
              borderRadius: 10,
              background: '#edf3f1',
              color: '#102321',
              fontSize: getAccessibilityFontSize(preferences.textSize),
              lineHeight: 1.6,
            }}
          >
            Xem trước cỡ chữ
          </p>

          {preferencesError && (
            <p role="alert" style={{ color: '#b91c1c', fontSize: 12 }}>
              {preferencesError}
            </p>
          )}
        </section>

        <EntitlementPanel />

        <section
          className="settings-section"
          aria-labelledby="contribution-title"
        >
          <h2 id="contribution-title">Đóng góp cộng đồng</h2>

          <button
            className="contribution-entry"
            type="button"
            onClick={() => navigate('/contribute')}
          >
            <span className="contribution-entry__icon" aria-hidden="true">
              <HandHeart size={21} />
            </span>

            <span className="contribution-entry__content">
              <strong>Đóng góp dữ liệu</strong>
              <small>
                Xem hướng dẫn quay, lịch sử và quy tắc đóng góp.
              </small>
              <span className="contribution-entry__points">
                Xem lịch sử kiểm định và điểm
              </span>
            </span>

            <ChevronRight
              className="contribution-entry__arrow"
              size={19}
              aria-hidden="true"
            />
          </button>
        </section>

        <section
          className="settings-section"
          aria-labelledby="privacy-title"
        >
          <h2 id="privacy-title">Quyền riêng tư và dữ liệu</h2>

          <details
            style={{
              padding: 14,
              border: '1px solid #d7e3e0',
              borderRadius: 13,
              background: '#ffffff',
            }}
          >
            <summary style={{ cursor: 'pointer', fontSize: 13 }}>
              <ShieldCheck
                size={17}
                aria-hidden="true"
                style={{ verticalAlign: 'middle', marginRight: 6 }}
              />
              Video đóng góp được sử dụng như thế nào?
            </summary>

            <div style={{ fontSize: 12, lineHeight: 1.8 }}>
              <p>
                Các mục đích sử dụng video được trình bày riêng:
                lưu trữ, kiểm định chất lượng, huấn luyện mô hình
                và sử dụng thương mại.
              </p>
              <p>
                Chọn một mục đích không tự động đồng ý với
                những mục đích khác. Chính sách chi tiết được
                cung cấp tại bước xác nhận trước khi bật gửi.
              </p>
              <p>
                Các cài đặt phụ đề, cỡ chữ và tốc độ trên màn
                này được lưu trong trình duyệt của thiết bị.
              </p>
              <button
                className="logout-button"
                type="button"
                onClick={() => navigate('/contribute')}
              >
                Xem phần đóng góp
              </button>
            </div>
          </details>
        </section>

        <section
          className="settings-section"
          aria-labelledby="app-information-title"
        >
          <h2 id="app-information-title">Thông tin ứng dụng</h2>

          <div className="setting-item">
            <span className="setting-item__icon" aria-hidden="true">
              <Info size={19} />
            </span>
            <span className="setting-item__content">
              <strong>SignBridge</strong>
              <small>Phiên bản ứng dụng</small>
            </span>
            <span className="setting-item__value">
              {APP_VERSION}
            </span>
          </div>
        </section>

        {logoutError && (
          <p role="alert" style={{ color: '#b91c1c', fontSize: 12 }}>
            {logoutError}
          </p>
        )}

        <button
          className="logout-button"
          type="button"
          disabled={loggingOut}
          onClick={() => void handleLogout()}
        >
          <LogOut size={17} />
          <span>{loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</span>
        </button>
      </div>
    </AppScreen>
  )
}