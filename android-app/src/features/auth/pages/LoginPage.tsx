import { useState, type FormEvent } from 'react'
import {
  Link,
  useNavigate,
} from 'react-router-dom'

import signBridgeLogo from '../../../assets/branding/signbridge-logo.png'
import { AuthLayout } from '../components/AuthLayout'
import { GoogleButton } from '../components/GoogleButton'
import { PasswordField } from '../components/PasswordField'

export function LoginPage() {
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  function navigateToHome() {
    navigate('/home', {
      replace: true,
    })
  }

  function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()
    navigateToHome()
  }

  return (
    <AuthLayout>
      <header className="auth-heading login-heading">
        <img
          className="auth-brand-logo"
          src={signBridgeLogo}
          alt="SignBridge"
        />

        <h1>Chào mừng trở lại</h1>

        <p>
          Đăng nhập để tiếp tục kết nối và học
          ngôn ngữ ký hiệu.
        </p>
      </header>

      <form
        className="auth-form"
        onSubmit={handleSubmit}
        noValidate
      >
        <div className="form-field">
          <label htmlFor="login-email">
            Email
          </label>

          <div className="input-shell">
            <input
              id="login-email"
              type="email"
              value={email}
              autoComplete="email"
              placeholder="ten@email.com"
              onChange={(event) =>
                setEmail(event.target.value)
              }
            />
          </div>
        </div>

        <PasswordField
          id="login-password"
          label="Mật khẩu"
          value={password}
          autoComplete="current-password"
          onChange={setPassword}
        />

        <button
          className="primary-button"
          type="submit"
        >
          Đăng nhập
        </button>

        <div className="auth-divider">
          <span>Hoặc</span>
        </div>

        <GoogleButton
          onClick={navigateToHome}
        />
      </form>

      <button
        className="text-button forgot-password"
        type="button"
      >
        Quên mật khẩu?
      </button>

      <p className="auth-switch">
        Chưa có tài khoản?{' '}
        <Link to="/register">
          Đăng ký
        </Link>
      </p>
    </AuthLayout>
  )
}