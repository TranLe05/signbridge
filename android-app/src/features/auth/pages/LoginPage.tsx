import { useRef, useState, type FormEvent } from 'react'
import {
  Link,
  useLocation,
  useNavigate,
} from 'react-router-dom'

import signBridgeLogo from '../../../assets/branding/signbridge-logo.png'
import { login, loginWithGoogle } from '../auth.service'
import { getLandingPath } from '../landing'
import { AuthLayout } from '../components/AuthLayout'
import { GoogleSignInButton } from '../components/GoogleSignInButton'
import { PasswordField } from '../components/PasswordField'

interface LoginErrors {
  email?: string
  password?: string
}

const PROTECTED_PATHS = [
  '/home',
  '/admin',
  '/review',
  '/settings',
  '/plans',
  '/payment-result',
  '/teacher',
  '/company',
  '/learner',
  '/profile',
  '/learning/progress',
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

  if (
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('\\') ||
    Array.from(path).some((character) => {
      const code = character.charCodeAt(0)
      return code <= 31 || code === 127
    })
  ) {
    return '/home'
  }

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
  const [loginMethod, setLoginMethod] = useState<
    'password' | 'google' | null
  >(null)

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
    setLoginMethod('password')

    try {
      const session = await login({
        email: normalizedEmail,
        password,
      })

      const returnPath = getSafeReturnPath(location.state)
      navigate(
        returnPath === '/home' ? await getLandingPath(session.user.role) : returnPath,
        { replace: true },
      )
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Đăng nhập thất bại. Vui lòng thử lại.',
      )
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
      setLoginMethod(null)
    }
  }

  async function handleGoogleCredential(idToken: string) {
    if (submittingRef.current) return

    submittingRef.current = true
    setIsSubmitting(true)
    setLoginMethod('google')
    setFormError('')
    setErrors({})

    try {
      const session = await loginWithGoogle(idToken)

      const returnPath = getSafeReturnPath(location.state)
      navigate(
        returnPath === '/home' ? await getLandingPath(session.user.role) : returnPath,
        { replace: true },
      )
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Đăng nhập Google thất bại. Vui lòng thử lại.',
      )
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
      setLoginMethod(null)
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
          aria-busy={
            isSubmitting && loginMethod === 'password'
          }
        >
          {isSubmitting && loginMethod === 'password'
            ? 'Đang đăng nhập…'
            : 'Đăng nhập'}
        </button>

        <div className="auth-divider">
          <span>Hoặc</span>
        </div>

        <GoogleSignInButton
          disabled={isSubmitting}
          onCredential={(credential) => {
            void handleGoogleCredential(credential)
          }}
          onError={setFormError}
        />

        {isSubmitting && loginMethod === 'google' && (
          <p role="status">
            Đang xác thực tài khoản Google…
          </p>
        )}
      </form>

      <button
        className="text-button forgot-password"
        type="button"
        disabled={isSubmitting}
        onClick={() => navigate('/forgot-password')}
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
