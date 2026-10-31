
import { useState } from 'react'
import { ChevronDown, Menu, X } from 'lucide-react'

import signBridgeLogo from '../../assets/branding/signbridge-logo.png'
import './Header.css'

export function Header() {
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  function closeMenu() {
    setIsMenuOpen(false)
  }

  return (
    <header className="site-header">
      <div className="site-container site-header__inner">
        <a
          className="site-header__brand"
          href="#home"
          aria-label="SignBridge - Trang chủ"
          onClick={closeMenu}
        >
          <img src={signBridgeLogo} alt="SignBridge" />
        </a>

        <button
          className="site-header__menu-button"
          type="button"
          aria-label={isMenuOpen ? 'Đóng menu' : 'Mở menu'}
          aria-expanded={isMenuOpen}
          aria-controls="main-navigation"
          onClick={() => setIsMenuOpen((current) => !current)}
        >
          {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>

        <nav
          id="main-navigation"
          className={`site-header__navigation ${
            isMenuOpen ? 'site-header__navigation--open' : ''
          }`}
          aria-label="Điều hướng chính"
        >
          <a href="#home" onClick={closeMenu}>
            Trang chủ
          </a>

          <details className="site-header__dropdown">
            <summary>
              Thông tin sản phẩm
              <ChevronDown size={16} />
            </summary>

            <div className="site-header__dropdown-menu">
              <a href="#features" onClick={closeMenu}>
                Chức năng
              </a>

              <a href="#feedback" onClick={closeMenu}>
                Gửi phản hồi
              </a>
            </div>
          </details>

          <a href="#download" onClick={closeMenu}>
            Tải ứng dụng
          </a>

          <a href="#contact" onClick={closeMenu}>
            Liên hệ
          </a>

          <a
            className="site-header__cta"
            href="https://app.signbridge.id.vn/login"
            target="_blank"
            rel="noopener noreferrer"
            onClick={closeMenu}
          >
            Trải nghiệm sản phẩm
          </a>
        </nav>
      </div>
    </header>
  )
}
