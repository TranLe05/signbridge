import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AppScreen } from '../../../components/layout/AppScreen'
import { apiRequest } from '../../../lib/api-client'
import { loadContributionNotice, type ContributionNotice } from '../contribution.backend'
import '../contribution.css'

export function ContributionConsentPage() {
  const { id = '' } = useParams()
  const [loadedId, setLoadedId] = useState('')
  const [notice, setNotice] = useState<ContributionNotice | null>(null)
  const [values, setValues] = useState<Record<string, boolean>>({})
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const lock = useRef(false)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([loadContributionNotice(controller.signal), apiRequest<{ consents: Record<string, boolean> }>(`/contributions/${encodeURIComponent(id)}/consents`, { signal: controller.signal })]).then(([policy, data]) => {
      if (controller.signal.aborted) return
      if (!data?.consents || !Object.values(data.consents).every(value => typeof value === 'boolean')) throw new Error('Lựa chọn sử dụng video không hợp lệ.')
      setNotice(policy); setValues(data.consents); setLoadedId(id)
    }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Chưa tải được lựa chọn của bạn.') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [id, attempt])
  async function save() {
    if (lock.current || !notice || loadedId !== id || loading) return
    lock.current = true; setBusy(true); setError(''); setMessage('')
    try {
      // False is explicit withdrawal, never silently re-enable a purpose.
      const purposes = new Set([...notice.purposes.map(p => p.purpose), ...Object.keys(values)])
      await apiRequest(`/contributions/${encodeURIComponent(id)}/consents`, { method: 'POST', body: { policyVersion: notice.policyVersion, consents: [...purposes].map(purpose => ({ purpose, granted: values[purpose] === true })) } })
      if (mounted.current) setMessage('Đã lưu lựa chọn. Motion liên quan sẽ bị ẩn khi bạn rút đồng ý công bố.')
    } catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : 'Chưa lưu được lựa chọn.') }
    finally { lock.current = false; if (mounted.current) setBusy(false) }
  }
  const known: Record<string, string> = { storage: 'Lưu trữ video', qa_review: 'Kiểm định chất lượng', training: 'Huấn luyện mô hình', commercial: 'Sử dụng thương mại', motion_publication: 'Công bố chuyển động avatar trong từ điển' }
  return <AppScreen activeNavigation="profile"><div className="plans-page"><Link to="/contribute/history">← Lịch sử đóng góp</Link><h1>Quyền sử dụng video</h1>
    <p>Bạn có thể thay đổi từng mục đích. Rút đồng ý có thể dừng kiểm định, xử lý motion hoặc sử dụng dữ liệu trong các lần tiếp theo. Dữ liệu đã thuộc bộ huấn luyện đóng băng có thể không thu hồi được.</p>
    {(loading || loadedId !== id) && !error && <p role="status">Đang tải lựa chọn…</p>}
    {error && <p role="alert">{error}<button className="catalog-button" disabled={busy} onClick={() => { setError(''); setLoading(true); setAttempt(x => x + 1) }}>Tải lại dữ liệu</button></p>}
    {notice && !loading && loadedId === id && <><p>Chính sách: {notice.policyVersion}</p>{[...new Set([...notice.purposes.map(p => p.purpose), ...Object.keys(values)])].filter(purpose => purpose in known).map(purpose => {
      const item = notice.purposes.find(row => row.purpose === purpose)
      return <label key={purpose} className="contribution-consent"><input type="checkbox" disabled={busy || (!item && values[purpose] !== true)} checked={values[purpose] === true} onChange={event => setValues(current => ({ ...current, [purpose]: event.target.checked }))} /><span><strong>{known[purpose]}</strong><br />{item?.description}</span></label>
    })}<button className="plans-primary" disabled={busy} onClick={() => void save()}>{busy ? 'Đang lưu…' : 'Lưu lựa chọn sử dụng video'}</button></>}
    {message && <p role="status">{message}</p>}
  </div></AppScreen>
}
