import { saveAccountPreferences } from '../../settings/subscriptions.api'

import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { register, loginWithGoogle } from '../auth.service'
import { AuthLayout } from '../components/AuthLayout'
import { GoogleSignInButton } from '../components/GoogleSignInButton'
import { PasswordField } from '../components/PasswordField'

interface RegisterErrors {
  fullName?: string
  email?: string
  password?: string
  organizationName?: string
}

export function RegisterPage() {
  const navigate = useNavigate()

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [accountType, setAccountType] = useState<'personal' | 'business'>('personal')
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly')
  const [organizationName, setOrganizationName] = useState('')

  const [errors, setErrors] = useState<RegisterErrors>({})
  const [formError, setFormError] = useState('')

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)

  const [registerMethod, setRegisterMethod] = useState<
    'password' | 'google' | null
  >(null)

  const submittingRef = useRef(false)

  function clearError(field: keyof RegisterErrors) {
    setErrors((current) => ({
      ...current,
      [field]: undefined,
    }))

    setFormError('')
  }

  // Dang ky bang email va mat khau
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

    if (accountType === 'business' && !organizationName.trim()) nextErrors.organizationName = 'Vui lòng nhập tên doanh nghiệp.'

    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) return

    setFullName(normalizedName)
    setEmail(normalizedEmail)

    submittingRef.current = true
    setIsSubmitting(true)
    setRegisterMethod('password')

    try {
      await register({
        displayName: normalizedName,
        email: normalizedEmail,
        password, accountType, billingCycle, organizationName,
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
      setRegisterMethod(null)
    }
  }

  // Dang ky / dang nhap bang Google
  async function handleGoogleCredential(idToken: string) {
    if (submittingRef.current || isSuccess) return
    if (accountType === 'business' && !organizationName.trim()) {
      setErrors({ organizationName: 'Vui lòng nhập tên doanh nghiệp.' }); return
    }

    submittingRef.current = true
    setIsSubmitting(true)
    setRegisterMethod('google')

    setFormError('')
    setErrors({})

    try {
      // Backend xac minh Google ID Token.
      // Neu chua co tai khoan, Backend tao tai khoan moi.
      // Neu da co tai khoan Google, Backend dang nhap.
      await loginWithGoogle(idToken)

      await saveAccountPreferences({ accountType, billingCycle, organizationName: accountType === 'business' ? organizationName.trim() : null })
      navigate('/plans', { replace: true })
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'Đăng ký bằng Google thất bại. Vui lòng thử lại.',
      )
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
      setRegisterMethod(null)
    }
  }

  return (
    <AuthLayout>
      <header className="auth-heading register-heading">
        <span className="register-label">
          TẠO TÀI KHOẢN
        </span>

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

          <Link
            className="primary-button"
            to="/login"
            state={{ from: '/plans' }}
          >
            Đăng nhập để xem gói đã chọn
          </Link>
        </div>
      ) : (
        <form
          className="auth-form register-form"
          onSubmit={handleSubmit}
          noValidate
          aria-busy={isSubmitting}
        >
          <fieldset className="registration-plan" disabled={isSubmitting}>
            <legend>Chọn gói sử dụng</legend>
            <label htmlFor="account-type">Loại tài khoản</label>
            <select id="account-type" value={accountType} onChange={event => setAccountType(event.target.value as 'personal' | 'business')}>
              <option value="personal">Cá nhân</option><option value="business">Doanh nghiệp</option>
            </select>
            <label htmlFor="billing-cycle">Chu kỳ</label>
            <select id="billing-cycle" value={billingCycle} onChange={event => setBillingCycle(event.target.value as 'monthly' | 'yearly')}>
              <option value="monthly">Theo tháng</option><option value="yearly">Theo năm</option>
            </select>
            {accountType === 'business' && <>
              <label htmlFor="organization-name">Tên doanh nghiệp</label>
              <input id="organization-name" value={organizationName} maxLength={150} autoComplete="organization" required
                aria-invalid={!!errors.organizationName} onChange={event => { setOrganizationName(event.target.value); clearError('organizationName') }} />
              {errors.organizationName && <small role="alert" className="field-error">{errors.organizationName}</small>}
            </>}
            <small>Bạn có thể xem giá và mua gói sau khi đăng nhập. Đăng ký tài khoản không thu tiền.</small>
          </fieldset>

          {/* Ho va ten */}
          <div className="form-field">
            <label htmlFor="register-name">
              Họ và tên
            </label>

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

          {/* Email */}
          <div className="form-field">
            <label htmlFor="register-email">
              Email
            </label>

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

          {/* Mat khau */}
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

          {/* Loi dang ky */}
          {formError && (
            <p className="field-error" role="alert">
              {formError}
            </p>
          )}

          {/* Dang ky bang email */}
          <button
            className="primary-button"
            type="submit"
            disabled={isSubmitting}
            aria-busy={
              isSubmitting &&
              registerMethod === 'password'
            }
          >
            {isSubmitting &&
            registerMethod === 'password'
              ? 'Đang đăng ký…'
              : 'Đăng ký'}
          </button>

          {/* Phan cach */}
          <div className="auth-divider">
            <span>Hoặc</span>
          </div>

          {/* Dang ky bang Google */}
          <GoogleSignInButton
            disabled={isSubmitting}
            onCredential={(credential) => {
              void handleGoogleCredential(credential)
            }}
            onError={setFormError}
          />

          {isSubmitting &&
            registerMethod === 'google' && (
              <p role="status" aria-live="polite">
                Đang xác thực tài khoản Google…
              </p>
            )}
        </form>
      )}

      <p className="auth-switch">
        Đã có tài khoản?{' '}
        <Link to="/login">
          Đăng nhập
        </Link>
      </p>
    </AuthLayout>
  )
}
