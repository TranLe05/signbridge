import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SettingsSubpage } from '../components/SettingsSubpage'
import { createOrganization, getMyOrganization, type MyOrganization } from '../subscriptions.api'
import '../plans.css'

export function OrganizationSettingsPage() {
  const [params] = useSearchParams()
  const [organization, setOrganization] = useState<MyOrganization | null>(null)
  const [name, setName] = useState('')
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const lock = useRef(false)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    const controller = new AbortController()
    void getMyOrganization(controller.signal).then(org => {
      if (!controller.signal.aborted) { setOrganization(org); setState('ready') }
    }).catch(failure => {
      if (!controller.signal.aborted) { setState('error'); setError(failure instanceof Error ? failure.message : 'Chưa tải được tổ chức.') }
    })
    return () => controller.abort()
  }, [attempt])
  function retry() { setError(''); setState('loading'); setAttempt(x => x + 1) }
  async function create(event: FormEvent) {
    event.preventDefault()
    if (lock.current || state !== 'ready' || name.trim().length < 2) return
    lock.current = true; setBusy(true); setError('')
    try {
      await createOrganization(name)
      if (mounted.current) retry()
    } catch (failure) {
      // A timed-out POST can still have created the organization. Read before retrying.
      if (mounted.current) { setState('error'); setError(failure instanceof Error ? failure.message : 'Chưa xác nhận được tổ chức. Hãy tải lại.') }
    } finally { lock.current = false; if (mounted.current) setBusy(false) }
  }
  return <SettingsSubpage title="Tổ chức của tôi">
    {state === 'loading' && <p role="status">Đang tải tổ chức…</p>}
    {error && <div role="alert"><p>{error}</p><button className="plans-secondary" disabled={busy} onClick={retry}>Tải lại tổ chức</button></div>}
    {state === 'ready' && (organization ? <section className="plans-card"><h2>{organization.name}</h2><p>{organization.role === 'owner' ? 'Chủ tổ chức' : 'Thành viên'}</p><p>{organization.seatsUsed} học viên{organization.seatLimit !== null ? ` / ${organization.seatLimit}` : ''}</p>{organization.joinCode && <p>Mã tham gia: <strong>{organization.joinCode}</strong></p>}
      <Link className="plans-link" to={params.get('plan') ? `/plans/checkout?plan=${encodeURIComponent(params.get('plan')!)}` : '/plans?type=business'}>{params.get('plan') ? 'Tiếp tục với gói đã chọn' : 'Xem gói doanh nghiệp'}</Link>
    </section> : <form className="plans-card" onSubmit={event => void create(event)}><h2>Tạo tổ chức</h2><p>Tạo không gian học cho đội ngũ của bạn.</p><label htmlFor="organization-name">Tên doanh nghiệp</label><input className="plan-organization" id="organization-name" autoComplete="organization" value={name} maxLength={200} disabled={busy} onChange={event => setName(event.target.value)} /><button className="plans-primary" disabled={busy || name.trim().length < 2}>{busy ? 'Đang tạo…' : 'Tạo tổ chức'}</button></form>)}
  </SettingsSubpage>
}
