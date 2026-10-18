import { useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import {
  resetPassword,
  ResetPasswordTokenError,
} from '../auth.service'
import { AuthLayout } from '../components/AuthLayout'
import { PasswordField } from '../components/PasswordField'

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const tokens = searchParams.getAll('token')
  const token =
    tokens.length === 1 ? tokens[0].trim() : ''

  return <ResetPasswordForm key={token} token={token} />
}

function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [confirmationError, setConfirmationError] = useState('')
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const [isInvalidToken, setIsInvalidToken] = useState(false)

  const submittingRef = useRef(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (
      submittingRef.current ||
      isSuccess ||
      isInvalidToken ||
      !token
    ) {
      return
    }

    let nextPasswordError = ''
    let nextConfirmationError = ''

    if (password.length < 8) {
      nextPasswordError = 'Mật khẩu cần ít nhất 8 ký tự.'
    } else if (password.length > 128) {
      nextPasswordError = 'Mật khẩu không quá 128 ký tự.'
    } else if (
      !/\p{L}/u.test(password) ||
      !/\p{N}/u.test(password)
    ) {
      nextPasswordError = 'Mật khẩu cần có chữ và số.'
    }

    if (!confirmation) {
      nextConfirmationError = 'Vui lòng nhập lại mật khẩu.'
    } else if (confirmation !== password) {
      nextConfirmationError = 'Hai mật khẩu không khớp.'
    }

    setPasswordError(nextPasswordError)
    setConfirmationError(nextConfirmationError)
    setFormError('')

    if (nextPasswordError || nextConfirmationError) return

    submittingRef.current = true
    setIsSubmitting(true)

    try {
      await resetPassword(token, password)
      setPassword('')
      setConfirmation('')
      setIsSuccess(true)
    } catch (error) {
      if (error instanceof ResetPasswordTokenError) {
        setPassword('')
        setConfirmation('')
        setIsInvalidToken(true)
      } else {
        setFormError(
          error instanceof Error
            ? error.message
            : 'Đặt lại mật khẩu thất bại. Vui lòng thử lại.',
        )
      }
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <header className="auth-heading">
        <h1>Đặt lại mật khẩu</h1>
        <p>Tạo mật khẩu mới cho tài khoản SignBridge.</p>
      </header>

      {!token || isInvalidToken ? (
        <div className="auth-form">
          <p className="field-error" role="alert">
            {!token
              ? 'Liên kết đặt lại mật khẩu bị thiếu token.'
              : 'Liên kết không hợp lệ, đã được sử dụng hoặc đã hết hạn.'}
          </p>

          <Link className="primary-button" to="/forgot-password">
            Yêu cầu liên kết mới
          </Link>
        </div>
      ) : isSuccess ? (
        <div className="auth-form">
          <p role="status" aria-live="polite">
            Đã đặt lại mật khẩu. Vui lòng đăng nhập
            bằng mật khẩu mới.
          </p>

          <Link className="primary-button" to="/login">
            Đến trang đăng nhập
          </Link>
        </div>
      ) : (
        <form
          className="auth-form"
          onSubmit={handleSubmit}
          noValidate
          aria-busy={isSubmitting}
        >
          <PasswordField
            id="reset-password"
            label="Mật khẩu mới"
            value={password}
            autoComplete="new-password"
            placeholder="Ít nhất 8 ký tự, có chữ và số"
            error={passwordError}
            onChange={(value) => {
              if (submittingRef.current) return
              setPassword(value)
              setPasswordError('')
              setConfirmationError('')
              setFormError('')
            }}
          />

          <PasswordField
            id="reset-confirmation"
            label="Nhập lại mật khẩu mới"
            value={confirmation}
            autoComplete="new-password"
            error={confirmationError}
            onChange={(value) => {
              if (submittingRef.current) return
              setConfirmation(value)
              setConfirmationError('')
              setFormError('')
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
            {isSubmitting
              ? 'Đang cập nhật…'
              : 'Đặt lại mật khẩu'}
          </button>
        </form>
      )}

      <p className="auth-switch">
        <Link to="/login">Quay lại đăng nhập</Link>
      </p>
    </AuthLayout>
  )
}