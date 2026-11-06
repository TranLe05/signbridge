import { useEffect, useRef, useState } from 'react'
import { ChevronRight, HandHeart, Info, LogOut, ShieldCheck, SlidersHorizontal, Star } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import { AuthExpiredError, getCurrentUser, logout } from '../../auth/auth.service'
import type { AuthUser } from '../../auth/auth.type'

import '../settings.css'
import '../settings-navigation.css'
import '../../profile/profile.css'

const settingsLinks = [
  { to: '/offline', label: 'Camera ngoại tuyến', icon: SlidersHorizontal },
  { to: '/settings/display', label: 'Hiển thị và phát lại', icon: SlidersHorizontal },
  { to: '/settings/subscription', label: 'Gói của tôi', icon: Star },
  { to: '/plans', label: 'Khám phá các gói', icon: Star },
  { to: '/settings/organization', label: 'Tổ chức của tôi', icon: Star },
  { to: '/contribute', label: 'Đóng góp cộng đồng', icon: HandHeart },
  { to: '/settings/privacy', label: 'Quyền riêng tư', icon: ShieldCheck },
  { to: '/settings/about', label: 'Thông tin ứng dụng', icon: Info },
]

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

export function SettingsPage() {
  const navigate = useNavigate()

  const [user, setUser] = useState<AuthUser | null>(null)
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileError, setProfileError] = useState('')
  const [profileRetry, setProfileRetry] = useState(0)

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
      <div className="settings-page settings-overview">
        <header className="settings-header"><h1>Tài khoản</h1></header>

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
                onClick={() => {
                  setProfileLoading(true)
                  setProfileError('')
                  setUser(null)
                  setProfileRetry(value => value + 1)
                }}
              >
                Thử tải lại
              </button>
            </div>
          ) : user ? (
            <Link className="profile-card__edit" to="/profile" aria-label="Sửa hồ sơ">
              <div className="profile-avatar" aria-hidden="true">
                {getInitials(user)}
              </div>

              <div className="profile-information">
                <strong>
                  {user.displayName?.trim() || user.email}
                </strong>
                <span>{user.email}</span>
                <span>
                  Sửa hồ sơ
                </span>
              </div>
              <ChevronRight size={20} aria-hidden="true" />
            </Link>
          ) : (
            <p>Chưa có thông tin tài khoản.</p>
          )}
        </section>

        {user?.role === 'admin' && <Link className="settings-menu__link" to="/admin/motions"><Star size={20} /><span>Quản trị video và motion</span><ChevronRight size={19} /></Link>}
        {user?.role === 'qa' && <Link className="settings-menu__link" to="/contribute/review"><Star size={20} /><span>Kiểm định video</span><ChevronRight size={19} /></Link>}
        {(user?.role === 'admin' || user?.role === 'qa') && <Link className="settings-menu__link" to="/review/translations"><Star size={20} /><span>Duyệt câu chuyển đổi</span><ChevronRight size={19} /></Link>}
        <nav className="settings-menu" aria-label="Cài đặt và tiện ích">
          {settingsLinks.map(({ to, label, icon: Icon }) => (
            <Link className="settings-menu__link" to={to} key={to}>
              <Icon size={20} aria-hidden="true" />
              <span>{label}</span>
              <ChevronRight size={19} aria-hidden="true" />
            </Link>
          ))}
        </nav>

        {logoutError && (
          <p role="alert" style={{ color: '#b91c1c', fontSize: 14 }}>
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
