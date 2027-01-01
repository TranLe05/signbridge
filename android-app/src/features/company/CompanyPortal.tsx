import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Building2, ChartColumn, Users } from 'lucide-react'
import { getMyOrganization, inviteOrganizationTeacher, listOrganizationMembers, type MyOrganization, type OrganizationMember } from '../settings/subscriptions.api'
import { ApiError, apiRequest } from '../../lib/api-client'
import './company.css'

export function CompanyPortal({ members = false }: { members?: boolean }) {
  const [organization, setOrganization] = useState<MyOrganization | null>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    getMyOrganization(controller.signal).then(org => {
      if (!controller.signal.aborted) setOrganization(org)
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Chưa tải được tổ chức.')
    })
    return () => controller.abort()
  }, [attempt])

  if (organization?.role !== 'owner') return <main className="company-state">
    <Link to="/settings/organization">← Tổ chức của tôi</Link>
    <h1>Quản trị công ty</h1>
    {error ? <div role="alert">{error} <button onClick={() => { setError(''); setAttempt(n => n + 1) }}>Thử lại</button></div>
      : <p role="status">{organization === undefined ? 'Đang kiểm tra quyền…' : 'Chỉ chủ tổ chức được mở cổng quản trị.'}</p>}
  </main>

  return <div className="company-web">
    <aside><Link className="company-brand" to="/company">SignBridge</Link>
      <div className="company-org"><Building2 size={19} aria-hidden="true" /><strong>{organization.name}</strong></div>
      <nav aria-label="Quản trị công ty">
        <NavLink to="/company" end><ChartColumn size={18} /> Tổng quan</NavLink>
        <NavLink to="/company/members"><Users size={18} /> Thành viên</NavLink>
      </nav><Link className="company-back" to="/settings/organization">← Tổ chức của tôi</Link>
    </aside>
    <main><header>Quản trị công ty <span>/</span> {members ? 'Thành viên' : 'Tổng quan'}</header>
      <div className="company-content">{members ? <Roster key={organization.id} org={organization} /> : <Dashboard org={organization} />}</div>
    </main>
  </div>
}

function SeatCount({ org }: { org: MyOrganization }) {
  return <article className="company-card"><small>Suất học viên đang dùng</small>
    <strong>{org.seatsUsed}{org.seatLimit !== null && ' / ' + org.seatLimit}</strong>
    <small>{org.seatLimit === null ? 'Chưa có hạn mức từ gói đang hoạt động' : 'Mỗi học viên đang hoạt động dùng một suất'}</small></article>
}

interface Progress {
  assignedCount: number
  completedCount: number
  classes: { classId: string; name: string; teacher: { email: string; displayName: string | null } | null; assignedCount: number; completedCount: number }[]
}

function Dashboard({ org }: { org: MyOrganization }) {
  const [period, setPeriod] = useState<'week' | 'month'>('week')
  const days = period === 'week' ? 7 : 30
  const [result, setResult] = useState<{ days: number; data?: Progress; error?: string }>()
  useEffect(() => {
    const controller = new AbortController()
    apiRequest<Progress>(`/organizations/${encodeURIComponent(org.id)}/progress?days=${days}`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ days, data }) })
      .catch(failure => { if (!controller.signal.aborted) setResult({ days, error: failure instanceof Error ? failure.message : 'Chưa tải được tiến độ.' }) })
    return () => controller.abort()
  }, [org.id, days])
  const current = result?.days === days ? result : undefined
  const rows = current?.data?.classes ?? []
  const done = current?.data?.completedCount ?? 0
  const total = current?.data?.assignedCount ?? 0
  const percent = (part: number, whole: number) => whole ? Math.round(part * 100 / whole) : 0
  return <>
    <div className="company-title"><div><h1>Tiến độ học tập</h1><p>{org.name}</p></div>
      <div className="company-switch" aria-label="Khoảng thời gian">{(['week','month'] as const).map(p =>
        <button key={p} aria-pressed={period === p} onClick={() => setPeriod(p)}>{p === 'week' ? '7 ngày' : '30 ngày'}</button>)}</div></div>
    {current?.error && <p role="alert">{current.error}</p>}
    {!current && <p role="status">Đang tải tiến độ…</p>}
    <section className="company-metrics" aria-label="Chỉ số">
      <article className="company-card"><small>Hoàn thành</small><strong>{percent(done, total)}%</strong><small>{done} / {total} lượt bài đã giao</small></article>
      <article className="company-card"><small>Chưa hoàn thành</small><strong>{total - done}</strong><small>Lượt bài cần hoàn thành</small></article>
      <SeatCount org={org} />
    </section>
    <h2>Tiến độ theo lớp</h2>
    <div className="company-table"><table><thead><tr><th>Lớp</th><th>Phụ trách</th><th>Đã hoàn thành</th><th>Tiến độ</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.classId}><th scope="row">{row.name}</th><td>{row.teacher?.displayName || row.teacher?.email || 'Chưa phân công'}</td><td>{row.completedCount} / {row.assignedCount}</td>
          <td><progress aria-label={row.name} value={row.completedCount} max={row.assignedCount || 1} /> {percent(row.completedCount, row.assignedCount)}%</td></tr>)}</tbody></table></div>
  </>
}

function Roster({ org }: { org: MyOrganization }) {
  const [rows, setRows] = useState<OrganizationMember[]>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [notice, setNotice] = useState('')
  const [sending, setSending] = useState(false)
  const inviteLock = useRef(false)
  const [email, setEmail] = useState('')
  const [formError, setFormError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    listOrganizationMembers(org.id, controller.signal).then(data => {
      if (!controller.signal.aborted) setRows(data)
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Chưa tải được danh sách.')
    })
    return () => controller.abort()
  }, [org.id, attempt])

  async function sendInvite(event: FormEvent) {
    event.preventDefault()
    if (inviteLock.current) return
    inviteLock.current = true
    setSending(true)
    setFormError('')
    const address = email.trim().toLowerCase()
    try {
      await inviteOrganizationTeacher(org.id, address)
      dialog.current?.close()
      setNotice(`Đã tạo lời mời cho ${address}.`)
      setError('')
      setRows(undefined)
      setAttempt(n => n + 1)
    } catch (failure) {
      const messages: Record<string, string> = {
        ALREADY_MEMBER: 'Email đã có trong danh sách thành viên hoặc đã được mời.',
        BELONGS_TO_OTHER_ORG: 'Giáo viên đang thuộc một công ty khác.',
        SEAT_LIMIT_REACHED: 'Công ty đã dùng hết số suất.',
        SUBSCRIPTION_INACTIVE: 'Gói của công ty đã hết hiệu lực.',
      }
      setFormError((failure instanceof ApiError && messages[failure.code]) ||
        (failure instanceof Error ? failure.message : 'Chưa xác nhận được lời mời. Hãy tải lại danh sách.'))
    } finally {
      inviteLock.current = false
      setSending(false)
    }
  }

  return <>
    <div className="company-title"><div><h1>Thành viên</h1><p>Giáo viên và học viên của {org.name}</p></div>
      <button className="company-primary" disabled={!rows} onClick={() => {
        setEmail(''); setFormError(''); setNotice(''); dialog.current?.showModal()
      }}>Mời giáo viên</button></div>
    <SeatCount org={org} />
    {notice && <p role="status">{notice}</p>}
    <h2>Danh sách thành viên</h2>
    {error ? <p role="alert">{error} <button onClick={() => { setError(''); setAttempt(n => n + 1) }}>Tải lại</button></p>
      : !rows ? <p role="status">Đang tải thành viên…</p> : rows.length === 0 ? <p>Tổ chức chưa có thành viên.</p>
      : <div className="company-table"><table><thead><tr><th>Thành viên</th><th>Email</th><th>Vai trò</th><th>Trạng thái</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.memberId}><th scope="row">{row.displayName || row.email}</th><td>{row.email}</td>
          <td>{{owner:'Quản trị công ty',teacher:'Giáo viên',learner:'Học viên'}[row.role] ?? row.role}</td><td>{({invited:'Chờ chấp nhận',active:'Đang hoạt động',inactive:'Ngừng hoạt động'} as Record<string, string>)[row.status ?? ''] ?? row.status ?? '—'}</td></tr>)}</tbody></table></div>}
    <dialog ref={dialog} onCancel={e => { if (inviteLock.current) e.preventDefault() }} aria-labelledby="company-invite-heading"><form onSubmit={sendInvite}>
      <h2 id="company-invite-heading">Mời giáo viên</h2>
      <p>Giáo viên nhận lời mời bằng email của mình.</p>
      <label>Email nhân viên<input type="email" disabled={sending} required maxLength={254} value={email} onChange={e => { setEmail(e.target.value); setFormError('') }} /></label>
      {formError && <p role="alert">{formError}</p>}
      <footer><button type="button" disabled={sending} onClick={() => dialog.current?.close()}>Hủy</button><button className="company-primary" disabled={sending}>{sending ? 'Đang gửi…' : 'Gửi lời mời'}</button></footer>
    </form></dialog>
  </>
}
