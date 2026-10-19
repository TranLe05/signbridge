
import { useRef, useState, type FormEvent } from 'react'
import {
  Link,
  useLocation,
  useNavigate,
} from 'react-router-dom'

import signBridgeLogo from '../../../assets/branding/signbridge-logo.png'
import { login } from '../auth.service'
import { AuthLayout } from '../components/AuthLayout'
import { GoogleButton } from '../components/GoogleButton'
import { PasswordField } from '../components/PasswordField'

interface LoginErrors {
  email?: string
  password?: string
}

const PROTECTED_PATHS = [
  '/home',
  '/settings',
  '/flashcards',
  '/contribute',
  '/camera',
  '/recognition-result',
  '/text-to-sign',
  '/avatar-player',
]

function getSafeReturnPath(state: unknown): string {
  if (
    typeof state !== 'object' ||
    state === null ||
    !('from' in state) ||
    typeof state.from !== 'string'
  ) {
    return '/home'
  }

  const path = state.from

  // Chỉ cho phép đường dẫn nội bộ.
  if (
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('\\') ||
    /[\u0000-\u001F\u007F]/.test(path)
  ) {
    return '/home'
  }

  // Chỉ quay về những route cần đăng nhập.
  const allowed = PROTECTED_PATHS.some(
    (prefix) =>
      path === prefix ||
      path.startsWith(`${prefix}/`) ||
      path.startsWith(`${prefix}?`) ||
      path.startsWith(`${prefix}#`),
  )

  return allowed ? path : '/home'
}

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<LoginErrors>({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const submittingRef = useRef(false)

  function handleEmailChange(value: string) {
    setEmail(value)
    setErrors((current) => ({
      ...current,
      email: undefined,
    }))
    setFormError('')
  }

  function handlePasswordChange(value: string) {
    setPassword(value)
    setErrors((current) => ({
      ...current,
      password: undefined,
    }))
    setFormError('')
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (submittingRef.current) return

    setFormError('')

    const normalizedEmail = email.trim()
    const nextErrors: LoginErrors = {}

    if (!normalizedEmail) {
      nextErrors.email = 'Vui lòng nhập email.'
    } else if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      nextErrors.email = 'Email không đúng định dạng.'
    }

    if (!password.trim()) {
      nextErrors.password = 'Vui lòng nhập mật khẩu.'
    }

    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) return

    setEmail(normalizedEmail)
    submittingRef.current = true
    setIsSubmitting(true)

    try {
      await login({
        email: normalizedEmail,
        password,
      })

      const returnPath = getSafeReturnPath(location.state)

      navigate(returnPath, { replace: true })
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Đăng nhập thất bại. Vui lòng thử lại.',
      )
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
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
        aria-busy={isSubmitting}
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
              name="email"
              type="email"
              value={email}
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="ten@email.com"
              required
              readOnly={isSubmitting}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={
                errors.email
                  ? 'login-email-error'
                  : undefined
              }
              onChange={(event) =>
                handleEmailChange(event.target.value)
              }
            />
          </div>

          {errors.email && (
            <small
              className="field-error"
              id="login-email-error"
              role="alert"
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
          onChange={(value) => {
            if (!submittingRef.current) {
              handlePasswordChange(value)
            }
          }}
        />

        {formError && (
          <p className="field-error" role="alert">
            {formError}
          </p>
        )}

        <button
          className="primary-button"
          type="submit"
          disabled={isSubmitting}
          aria-busy={isSubmitting}
        >
          {isSubmitting
            ? 'Đang đăng nhập…'
            : 'Đăng nhập'}
        </button>

        <div className="auth-divider">
          <span>Hoặc</span>
        </div>

        <GoogleButton
          onClick={() => {
            if (submittingRef.current) return

            setFormError(
              'Đăng nhập Google chưa được kết nối. Vui lòng thử lại sau.',
            )
          }}
        />
      </form>

      <button
        className="text-button forgot-password"
        type="button"
        disabled={isSubmitting}
        onClick={() =>
          setFormError(
            'Chức năng khôi phục mật khẩu chưa sẵn sàng.',
          )
        }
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
