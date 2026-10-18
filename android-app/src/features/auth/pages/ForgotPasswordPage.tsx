import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import { forgotPassword } from '../auth.service'
import { AuthLayout } from '../components/AuthLayout'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)

  const submittingRef = useRef(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (submittingRef.current || isSuccess) return

    const normalizedEmail = email.trim()

    setEmailError('')
    setFormError('')

    if (!normalizedEmail) {
      setEmailError('Vui lòng nhập email.')
      return
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setEmailError('Email không đúng định dạng.')
      return
    }

    setEmail(normalizedEmail)
    submittingRef.current = true
    setIsSubmitting(true)

    try {
      await forgotPassword(normalizedEmail)
      setIsSuccess(true)
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Không thể gửi yêu cầu. Vui lòng thử lại.',
      )
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <header className="auth-heading">
        <h1>Quên mật khẩu?</h1>
        <p>
          Nhập email tài khoản để yêu cầu đặt lại mật khẩu.
        </p>
      </header>

      {isSuccess ? (
        <div className="auth-form">
          <p role="status" aria-live="polite">
            Nếu email này có tài khoản, bạn sẽ nhận được
            hướng dẫn đặt lại mật khẩu. Hãy kiểm tra cả
            thư mục thư rác.
          </p>

          <button
            className="text-button"
            type="button"
            onClick={() => {
              setIsSuccess(false)
              setFormError('')
              setEmailError('')
            }}
          >
            Dùng email khác
          </button>
        </div>
      ) : (
        <form
          className="auth-form"
          onSubmit={handleSubmit}
          noValidate
          aria-busy={isSubmitting}
        >
          <div className="form-field">
            <label htmlFor="forgot-email">Email</label>

            <div
              className={`input-shell ${
                emailError ? 'has-error' : ''
              }`}
            >
              <input
                id="forgot-email"
                name="email"
                type="email"
                value={email}
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="ten@email.com"
                required
                readOnly={isSubmitting}
                aria-invalid={Boolean(emailError)}
                aria-describedby={
                  emailError ? 'forgot-email-error' : undefined
                }
                onChange={(event) => {
                  setEmail(event.target.value)
                  setEmailError('')
                  setFormError('')
                }}
              />
            </div>

            {emailError && (
              <small
                id="forgot-email-error"
                className="field-error"
                role="alert"
              >
                {emailError}
              </small>
            )}
          </div>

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
            {isSubmitting
              ? 'Đang gửi yêu cầu…'
              : 'Gửi yêu cầu'}
          </button>
        </form>
      )}

      <p className="auth-switch">
        <Link to="/login">Quay lại đăng nhập</Link>
      </p>
    </AuthLayout>
  )
}