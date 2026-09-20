import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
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

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors: RegisterErrors = {}

    if (fullName.trim().length < 2) nextErrors.fullName = 'Vui lòng nhập họ và tên.'
    if (!/^\S+@\S+\.\S+$/.test(email)) nextErrors.email = 'Vui lòng nhập email hợp lệ.'
    if (password.length < 8) nextErrors.password = 'Mật khẩu cần ít nhất 8 ký tự.'

    setErrors(nextErrors)
  }

  return (
    <AuthLayout>
      <header className="auth-heading register-heading">
        <span className="register-label">TẠO TÀI KHOẢN</span>
        <h1>Bắt đầu cùng SignBridge</h1>
        <p>Tạo tài khoản để lưu lịch sử, tiến độ học và phản hồi nhận diện.</p>
      </header>

      <form className="auth-form register-form" onSubmit={handleSubmit} noValidate>
        <div className="form-field">
          <label htmlFor="register-name">Họ và tên</label>
          <div className={`input-shell ${errors.fullName ? 'has-error' : ''}`}>
            <input
              id="register-name"
              value={fullName}
              autoComplete="name"
              placeholder="Nguyễn Văn An"
              aria-invalid={Boolean(errors.fullName)}
              onChange={(event) => setFullName(event.target.value)}
            />
          </div>
          {errors.fullName && <small className="field-error">{errors.fullName}</small>}
        </div>

        <div className="form-field">
          <label htmlFor="register-email">Email</label>
          <div className={`input-shell ${errors.email ? 'has-error' : ''}`}>
            <input
              id="register-email"
              type="email"
              value={email}
              autoComplete="email"
              placeholder="ten@email.com"
              aria-invalid={Boolean(errors.email)}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          {errors.email && <small className="field-error">{errors.email}</small>}
        </div>

        <PasswordField
          id="register-password"
          label="Mật khẩu"
          value={password}
          autoComplete="new-password"
          placeholder="Tối thiểu 8 ký tự"
          error={errors.password}
          onChange={setPassword}
        />

        <button className="primary-button" type="submit">Đăng ký</button>

        <div className="auth-divider"><span>Hoặc</span></div>
        <GoogleButton />
      </form>

      <p className="auth-legal">
        Bằng việc tiếp tục, bạn đồng ý với <button type="button">Điều khoản</button> và{' '}
        <button type="button">Chính sách quyền riêng tư</button>.
      </p>

      <p className="auth-switch">
        Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
      </p>
    </AuthLayout>
  )
}
