import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import { register } from '../auth.service'
import { AuthLayout } from '../components/AuthLayout'
import { GoogleButton } from '../components/GoogleButton'
import { PasswordField } from '../components/PasswordField'

interface RegisterErrors {
  fullName?: string
  email?: string
  password?: string
}

export function RegisterPage() {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<RegisterErrors>({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)

  const submittingRef = useRef(false)

  function clearError(field: keyof RegisterErrors) {
    setErrors((current) => ({
      ...current,
      [field]: undefined,
    }))
    setFormError('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (submittingRef.current || isSuccess) return

    const normalizedName = fullName.trim()
    const normalizedEmail = email.trim()
    const nextErrors: RegisterErrors = {}

    setFormError('')

    if (normalizedName.length < 2) {
      nextErrors.fullName = 'Vui lòng nhập họ và tên.'
    } else if (normalizedName.length > 120) {
      nextErrors.fullName = 'Họ và tên không quá 120 ký tự.'
    }

    if (!normalizedEmail) {
      nextErrors.email = 'Vui lòng nhập email.'
    } else if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      nextErrors.email = 'Email không đúng định dạng.'
    }

    if (password.length < 8) {
      nextErrors.password = 'Mật khẩu cần ít nhất 8 ký tự.'
    } else if (password.length > 128) {
      nextErrors.password = 'Mật khẩu không quá 128 ký tự.'
    } else if (
      !/\p{L}/u.test(password) ||
      !/\p{N}/u.test(password)
    ) {
      nextErrors.password = 'Mật khẩu cần có chữ và số.'
    }

    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) return

    setFullName(normalizedName)
    setEmail(normalizedEmail)
    submittingRef.current = true
    setIsSubmitting(true)

    try {
      await register({
        displayName: normalizedName,
        email: normalizedEmail,
        password,
      })

      setPassword('')
      setIsSuccess(true)
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Đăng ký thất bại. Vui lòng thử lại.',
      )
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <header className="auth-heading register-heading">
        <span className="register-label">TẠO TÀI KHOẢN</span>
        <h1>Bắt đầu cùng SignBridge</h1>
        <p>
          Tạo tài khoản để lưu lịch sử, tiến độ học
          và phản hồi nhận diện.
        </p>
      </header>

      {isSuccess ? (
        <div className="auth-form">
          <p role="status" aria-live="polite">
            Tạo tài khoản thành công. Bạn có thể đăng nhập
            bằng email vừa đăng ký.
          </p>

          <Link className="primary-button" to="/login">
            Đến trang đăng nhập
          </Link>
        </div>
      ) : (
        <form
          className="auth-form register-form"
          onSubmit={handleSubmit}
          noValidate
          aria-busy={isSubmitting}
        >
          <div className="form-field">
            <label htmlFor="register-name">Họ và tên</label>

            <div
              className={`input-shell ${
                errors.fullName ? 'has-error' : ''
              }`}
            >
              <input
                id="register-name"
                name="displayName"
                value={fullName}
                autoComplete="name"
                placeholder="Nguyễn Văn An"
                required
                readOnly={isSubmitting}
                aria-invalid={Boolean(errors.fullName)}
                aria-describedby={
                  errors.fullName
                    ? 'register-name-error'
                    : undefined
                }
                onChange={(event) => {
                  setFullName(event.target.value)
                  clearError('fullName')
                }}
              />
            </div>

            {errors.fullName && (
              <small
                id="register-name-error"
                className="field-error"
                role="alert"
              >
                {errors.fullName}
              </small>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="register-email">Email</label>

            <div
              className={`input-shell ${
                errors.email ? 'has-error' : ''
              }`}
            >
              <input
                id="register-email"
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
                    ? 'register-email-error'
                    : undefined
                }
                onChange={(event) => {
                  setEmail(event.target.value)
                  clearError('email')
                }}
              />
            </div>

            {errors.email && (
              <small
                id="register-email-error"
                className="field-error"
                role="alert"
              >
                {errors.email}
              </small>
            )}
          </div>

          <PasswordField
            id="register-password"
            label="Mật khẩu"
            value={password}
            autoComplete="new-password"
            placeholder="Ít nhất 8 ký tự, có chữ và số"
            error={errors.password}
            onChange={(value) => {
              if (submittingRef.current) return
              setPassword(value)
              clearError('password')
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
          >
            {isSubmitting ? 'Đang đăng ký…' : 'Đăng ký'}
          </button>

          <div className="auth-divider">
            <span>Hoặc</span>
          </div>

          <GoogleButton
            onClick={() => {
              if (submittingRef.current) return
              setFormError(
                'Đăng ký Google chưa được kết nối.',
              )
            }}
          />
        </form>
      )}

      <p className="auth-switch">
        Đã có tài khoản?{' '}
        <Link to="/login">Đăng nhập</Link>
      </p>
    </AuthLayout>
  )
}