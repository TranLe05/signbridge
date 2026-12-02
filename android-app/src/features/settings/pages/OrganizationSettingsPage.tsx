import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SettingsSubpage } from '../components/SettingsSubpage'
import { createOrganization, getMyOrganization, joinOrganization, listOrganizationMembers, removeOrganizationMember, type OrganizationMember, type MyOrganization } from '../subscriptions.api'
import '../plans.css'

export function OrganizationSettingsPage() {
  const [params] = useSearchParams()
  const [organization, setOrganization] = useState<MyOrganization | null>(null)
  const [name, setName] = useState('')
  const [joinCode, setJoinCode] = useState('')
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
  async function join(event: FormEvent) {
    event.preventDefault()
    if (lock.current || state !== 'ready' || !joinCode.trim()) return
    lock.current = true; setBusy(true); setError('')
    try { await joinOrganization(joinCode); if (mounted.current) retry() }
    catch (failure) { if (mounted.current) { setState('error'); setError(failure instanceof Error ? failure.message : 'Chưa tham gia được tổ chức.') } }
    finally { lock.current = false; if (mounted.current) setBusy(false) }
  }
  return <SettingsSubpage title="Tổ chức của tôi">
    {state === 'loading' && <p role="status">Đang tải tổ chức…</p>}
    {error && <div role="alert"><p>{error}</p><button className="plans-secondary" disabled={busy} onClick={retry}>Tải lại tổ chức</button></div>}
    {state === 'ready' && (organization ? <section className="plans-card"><h2>{organization.name}</h2><p>{organization.role === 'owner' ? 'Chủ tổ chức' : 'Thành viên'}</p><p>{organization.seatsUsed} học viên{organization.seatLimit !== null ? ` / ${organization.seatLimit}` : ''}</p>{organization.joinCode && <p>Mã tham gia: <strong>{organization.joinCode}</strong></p>}
      {organization.role === 'owner' && <p><Link className="plans-primary" to="/company">Mở cổng quản trị công ty</Link></p>}
      <Link className="plans-link" to={params.get('plan') ? `/plans/checkout?plan=${encodeURIComponent(params.get('plan')!)}` : '/plans?type=business'}>{params.get('plan') ? 'Tiếp tục với gói đã chọn' : 'Xem gói doanh nghiệp'}</Link>
    </section> : <div className="organization-actions"><form className="plans-card" onSubmit={event => void join(event)}><h2>Tham gia tổ chức</h2><p>Nhập mã do chủ tổ chức cung cấp. Tổ chức cần có gói đang hoạt động và còn chỗ.</p><label htmlFor="organization-code">Mã tham gia</label><input id="organization-code" className="plan-organization" autoComplete="off" maxLength={16} value={joinCode} disabled={busy} onChange={event => setJoinCode(event.target.value.toUpperCase())} /><button className="plans-primary" disabled={busy || !joinCode.trim()}>{busy ? 'Đang kiểm tra…' : 'Tham gia tổ chức'}</button></form><form className="plans-card" onSubmit={event => void create(event)}><h2>Tạo tổ chức</h2><p>Tạo không gian học cho đội ngũ của bạn.</p><label htmlFor="organization-name">Tên doanh nghiệp</label><input className="plan-organization" id="organization-name" autoComplete="organization" value={name} maxLength={200} disabled={busy} onChange={event => setName(event.target.value)} /><button className="plans-primary" disabled={busy || name.trim().length < 2}>{busy ? 'Đang tạo…' : 'Tạo tổ chức'}</button></form></div>)}
    {state === 'ready' && organization?.role === 'owner' && <Members organization={organization} onChanged={retry} />}
  </SettingsSubpage>
}


function Members({ organization, onChanged }: { organization: MyOrganization; onChanged: () => void }) {
  const [members, setMembers] = useState<OrganizationMember[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const lock = useRef(false)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    const controller = new AbortController()
    void listOrganizationMembers(organization.id, controller.signal).then(rows => { if (!controller.signal.aborted) setMembers(rows) }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Chưa tải được thành viên.') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [organization.id, organization.seatsUsed, attempt])
  async function remove(member: OrganizationMember) {
    if (lock.current || member.role === 'owner') return
    lock.current = true; setRemoving(true); setError('')
    try {
      await removeOrganizationMember(organization.id, member.memberId)
      if (mounted.current) { setMembers(current => current.filter(row => row.memberId !== member.memberId)); setConfirm(null); onChanged() }
    } catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : 'Chưa gỡ được thành viên.') }
    finally { lock.current = false; if (mounted.current) setRemoving(false) }
  }
  return <section className="plans-card"><h2>Thành viên</h2>
    {loading && <p role="status">Đang tải thành viên…</p>}
    {error && <p role="alert">{error}<button className="plans-secondary" disabled={removing} onClick={() => { setError(''); setLoading(true); setAttempt(x => x + 1) }}>Tải lại</button></p>}
    <ul className="organization-members">{members.map(member => <li key={member.memberId}><strong>{member.displayName || member.email}</strong><span>{member.email}</span><small>{member.role === 'owner' ? 'Chủ tổ chức' : 'Thành viên'}</small>
      {member.role !== 'owner' && (confirm === member.memberId ? <div role="group" aria-label={`Xác nhận gỡ ${member.email}`}><p>Gỡ thành viên này khỏi tổ chức và quyền sử dụng gói?</p><button className="plans-secondary" disabled={removing} onClick={() => void remove(member)}>{removing ? 'Đang gỡ…' : 'Xác nhận gỡ'}</button><button className="plans-link" disabled={removing} onClick={() => setConfirm(null)}>Hủy</button></div> : <button className="plans-link" disabled={removing} onClick={() => setConfirm(member.memberId)}>Gỡ khỏi tổ chức</button>)}
    </li>)}</ul>
  </section>
}
