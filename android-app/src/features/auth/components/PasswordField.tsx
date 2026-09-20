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
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className={`input-shell ${error ? 'has-error' : ''}`}>
        <input
          id={id}
          type="password"
          value={value}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {error && <small className="field-error" id={`${id}-error`}>{error}</small>}
    </div>
  )
}
