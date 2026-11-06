import { Link } from 'react-router-dom'
import { useOnlineStatus } from './useOnlineStatus'

import './async-state.css'

interface AsyncStateProps {
  kind: 'loading' | 'error' | 'empty' | 'unavailable'
  title: string
  description?: string
  busy?: boolean
  action?: {
    label: string
    onClick: () => void
    disabled?: boolean
  }
}

export function AsyncState({
  kind,
  title,
  description,
  busy = false,
  action,
}: AsyncStateProps) {
  const pending = kind === 'loading' || busy

  return (
    <section
      className={`async-state async-state--${kind}`}
      role={kind === 'error' ? 'alert' : 'status'}
      aria-busy={pending}
      aria-atomic="true"
    >
      <p className="async-state__title">{title}</p>

      {description && (
        <p className="async-state__description">
          {description}
        </p>
      )}

      {action && (
        <button
          className="async-state__action"
          type="button"
          disabled={pending || action.disabled}
          onClick={action.onClick}
        >
          {action.label}
        </button>
      )}
    </section>
  )
}

export function OfflineNotice() {
  const online = useOnlineStatus()

  if (online) return null

  return (
    <aside
      className="async-offline"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <strong>Thiết bị đang báo ngoại tuyến.</strong>
      <span>
        Các chức năng cần Internet có thể chưa hoạt động.
        Hãy kiểm tra kết nối rồi thử lại.
      </span>
      <Link to="/offline">Mở tài nguyên và camera ngoại tuyến</Link>
    </aside>
  )
}