interface GoogleButtonProps {
  onClick?: () => void
  disabled?: boolean
}

export function GoogleButton({ onClick, disabled = false }: GoogleButtonProps) {
  return (
    <button className="google-button" type="button" onClick={onClick} disabled={disabled}>
      <img
        src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
        width="20"
        height="20"
        alt=""
        aria-hidden="true"
      />
      <span>Tiếp tục với Google</span>
    </button>
  )
}