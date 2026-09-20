import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import signBridgeLogo from '../../../assets/signbridge-logo.png'
import { AuthLayout } from '../components/AuthLayout'
import { GoogleButton } from '../components/GoogleButton'
import { PasswordField } from '../components/PasswordField'

interface LoginErrors {
  email?: string
  password?: string
}

export function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<LoginErrors>({})

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const nextErrors: LoginErrors = {}

    if (!/^\S+@\S+\.\S+$/.test(email)) {
      nextErrors.email = 'Vui lòng nhập email hợp lệ.'
    }

    if (!password) {
      nextErrors.password = 'Vui lòng nhập mật khẩu.'
    }

    setErrors(nextErrors)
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
          Đăng nhập để tiếp tục kết nối và học ngôn ngữ ký hiệu.
        </p>
      </header>

      <form
        className="auth-form"
        onSubmit={handleSubmit}
        noValidate
      >
        <div className="form-field">
          <label htmlFor="login-email">Email</label>

          <div
            className={`input-shell ${
              errors.email ? 'has-error' : ''
            }`}
          >
            <input
              id="login-email"
              type="email"
              value={email}
              autoComplete="email"
              placeholder="name@example.com"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={
                errors.email ? 'login-email-error' : undefined
              }
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>

          {errors.email && (
            <small
              className="field-error"
              id="login-email-error"
            >
              {errors.email}
            </small>
          )}
        </div>

        <PasswordField
          id="login-password"
          label="Mật khẩu"
          value={password}
          autoComplete="current-password"
          error={errors.password}
          onChange={setPassword}
        />

        <button className="primary-button" type="submit">
          Đăng nhập
        </button>

        <div className="auth-divider">
          <span>Hoặc</span>
        </div>

        <GoogleButton />
      </form>

      <button
        className="text-button forgot-password"
        type="button"
      >
        Quên mật khẩu?
      </button>

      <p className="auth-switch">
        Chưa có tài khoản?{' '}
        <Link to="/register">Đăng ký</Link>
      </p>
    </AuthLayout>
  )
}