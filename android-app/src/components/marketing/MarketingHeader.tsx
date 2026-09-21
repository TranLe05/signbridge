import { useEffect, useState } from 'react'
import {
  ChevronDown,
  Menu,
  X,
} from 'lucide-react'
import {
  Link,
  useLocation,
} from 'react-router-dom'

import signBridgeLogo from '../../assets/branding/signbridge-logo.png'

export function MarketingHeader() {
  const location = useLocation()

  const [isMenuOpen, setIsMenuOpen] =
    useState(false)

  const [
    isProductMenuOpen,
    setIsProductMenuOpen,
  ] = useState(false)

  useEffect(() => {
    setIsMenuOpen(false)
    setIsProductMenuOpen(false)
  }, [location.pathname, location.hash])

  return (
    <header className="marketing-header">
      <div className="marketing-header__inner">
        <Link
          className="marketing-brand"
          to="/"
          aria-label="SignBridge - Trang chủ"
        >
          <img
            src={signBridgeLogo}
            alt=""
          />

          <span>SignBridge</span>
        </Link>

        <nav
          className={`marketing-navigation ${
            isMenuOpen ? 'is-open' : ''
          }`}
          aria-label="Điều hướng website"
        >
          <a href="/#gioi-thieu">
            Trang chủ
          </a>

          <div className="marketing-navigation__dropdown">
            <button
              type="button"
              aria-expanded={isProductMenuOpen}
              onClick={() =>
                setIsProductMenuOpen(
                  (currentValue) => !currentValue,
                )
              }
            >
              <span>Thông tin sản phẩm</span>
              <ChevronDown size={16} />
            </button>

            <div
              className={`marketing-navigation__dropdown-menu ${
                isProductMenuOpen
                  ? 'is-open'
                  : ''
              }`}
            >
              <a href="/#chuc-nang">
                Các chức năng
              </a>

              <a href="/#trai-nghiem">
                Trải nghiệm giao diện
              </a>

              <a href="/#feedback">
                Gửi phản hồi
              </a>

              <a href="/#lo-trinh">
                Lộ trình phát triển
              </a>
            </div>
          </div>

          <a href="/#lien-he">
            Liên hệ
          </a>

          <Link
            className="marketing-navigation__cta"
            to="/login"
          >
            Trải nghiệm ngay
          </Link>
        </nav>

        <button
          className="marketing-menu-button"
          type="button"
          aria-label={
            isMenuOpen
              ? 'Đóng menu'
              : 'Mở menu'
          }
          aria-expanded={isMenuOpen}
          onClick={() =>
            setIsMenuOpen(
              (currentValue) => !currentValue,
            )
          }
        >
          {isMenuOpen ? (
            <X size={24} />
          ) : (
            <Menu size={24} />
          )}
        </button>
      </div>
    </header>
  )
}