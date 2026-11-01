import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import './password-field.css'

interface PasswordFieldProps {
  id: string
  label: string
  value: string
  autoComplete: string
  placeholder?: string
  error?: string
  onChange: (value: string) => void
}

export function PasswordField({
  id,
  label,
  value,
  autoComplete,
  placeholder = 'Nhập mật khẩu',
  error,
  onChange,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false)
  const toggleLabel = visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'

  return (
    <div className="form-field">
      <label id={`${id}-label`} htmlFor={id}>{label}</label>
      <div className={`input-shell ${error ? 'has-error' : ''}`}>
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          className="password-toggle"
          type="button"
          aria-label={toggleLabel}
          aria-describedby={`${id}-label`}
          aria-controls={id}
          aria-pressed={visible}
          title={toggleLabel}
          onClick={() => setVisible(value => !value)}
        >
          {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>
      {error && <small className="field-error" id={`${id}-error`}>{error}</small>}
    </div>
  )
}
