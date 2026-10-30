import { useEffect, useState } from 'react'

export function useCameraPermission(): string {
  const [label, setLabel] = useState('Đang kiểm tra')
  useEffect(() => {
    let alive = true
    let permission: PermissionStatus | null = null
    const refresh = () => {
      if (!alive || !permission) return
      setLabel(permission.state === 'granted' ? 'Đã cho phép' :
        permission.state === 'denied' ? 'Đã chặn' : 'Hỏi khi mở')
    }
    async function load() {
      try {
        if (!navigator.permissions?.query) {
          if (alive) setLabel('Xem ở Camera')
          return
        }
        const status = await navigator.permissions.query({ name: 'camera' as PermissionName })
        if (!alive) return
        permission = status
        refresh()
        status.addEventListener('change', refresh)
      } catch {
        if (alive) setLabel('Xem ở Camera')
      }
    }
    void load()
    return () => { alive = false; permission?.removeEventListener('change', refresh) }
  }, [])
  return label
}
