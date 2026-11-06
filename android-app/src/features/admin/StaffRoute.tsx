import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AppScreen } from '../../components/layout/AppScreen'
import { loadStaffRole } from './admin.api'
export function StaffRoute({ children, qa = false }: { children: ReactNode; qa?: boolean }) {
  const [role, setRole] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void loadStaffRole(controller.signal).then(row => { if (!controller.signal.aborted) setRole(row.user.role) }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Chưa kiểm tra được quyền.') })
    return () => controller.abort()
  }, [attempt])
  if (role === 'admin' || qa && role === 'qa') return children
  return <AppScreen activeNavigation="profile"><h1>Quyền truy cập</h1>{error ? <p role="alert">{error}<button className="catalog-button" onClick={() => { setError(''); setAttempt(x => x + 1) }}>Thử lại</button></p> : !role ? <p role="status">Đang kiểm tra quyền…</p> : <p>Bạn chưa có quyền sử dụng trang này.</p>}<Link to="/settings">Về tài khoản</Link></AppScreen>
}
