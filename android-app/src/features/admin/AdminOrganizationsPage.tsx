import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AppScreen } from '../../components/layout/AppScreen'
import { activateOrganizationContract, listAdminOrganizations, listOrganizationContracts, type AdminOrganization, type AdminPage, type OrganizationContract } from './admin.api'
import './admin.css'

export function AdminOrganizationsPage() {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<AdminPage<AdminOrganization> | null>(null)
  const [selected, setSelected] = useState<AdminOrganization | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => { void listAdminOrganizations(q, page, controller.signal).then(rows => { if (!controller.signal.aborted) setData(rows) }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Chưa tải được tổ chức.') }) }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [q, page, attempt])
  return <AppScreen activeNavigation="profile" wide><div className="admin-page"><Link to="/admin/motions">← Quản trị</Link><h1>Hợp đồng tổ chức</h1><p>Chỉ kích hoạt sau khi đã xác nhận hợp đồng và thanh toán theo quy trình của SignBridge.</p>
    <label>Tìm tổ chức<input value={q} maxLength={120} onChange={e => { setQ(e.target.value); setPage(1); setData(null); setSelected(null); setError('') }} /></label>
    {error && <p role="alert">{error}<button className="catalog-button" onClick={() => { setError(''); setAttempt(x => x + 1) }}>Tải lại</button></p>}
    {!data && !error && <p role="status">Đang tải tổ chức…</p>}
    <div className="admin-grid">{data?.items.map(org => <article className="plans-card" key={org.id}><h2>{org.name}</h2><p>{org.seatsUsed} học viên · {org.contactEmail || 'Chưa có email liên hệ'}</p><button className="catalog-button" onClick={() => setSelected(org)}>Xem hợp đồng và kích hoạt</button></article>)}</div>
    {data && !data.items.length && <p>Không có tổ chức phù hợp.</p>}
    <nav className="composition-actions"><button className="catalog-button" disabled={page <= 1} onClick={() => { setData(null); setPage(x => x - 1) }}>Trang trước</button><span>{page}/{Math.max(1, data?.totalPages ?? 1)}</span><button className="catalog-button" disabled={!data || page >= data.totalPages} onClick={() => { setData(null); setPage(x => x + 1) }}>Trang sau</button></nav>
    {selected && <Contract key={selected.id} organization={selected} />}
  </div></AppScreen>
}
function Contract({ organization }: { organization: AdminOrganization }) {
  const [rows, setRows] = useState<OrganizationContract[] | null>(null)
  const [planId, setPlanId] = useState('b2b_annual')
  const [seats, setSeats] = useState('25')
  const [days, setDays] = useState('365')
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [attempt, setAttempt] = useState(0)
  const lock = useRef(false)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    const controller = new AbortController()
    void listOrganizationContracts(organization.id, controller.signal).then(items => { if (!controller.signal.aborted) { setRows(items); setUncertain(false) } }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Chưa tải được hợp đồng.') })
    return () => controller.abort()
  }, [organization.id, attempt])
  const duplicate = !!reference.trim() && !!rows?.some(row => row.proposalRef === reference.trim())
  const valid = confirmed && rows !== null && !uncertain && !duplicate && reference.trim().length > 0 && notes.trim().length > 0 && Number.isSafeInteger(Number(seats)) && Number(seats) > 0 && Number(seats) <= 100000 && Number.isSafeInteger(Number(days)) && Number(days) > 0 && Number(days) <= 1100 && amount !== '' && Number.isSafeInteger(Number(amount)) && Number(amount) >= 0
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (lock.current || !valid) return
    lock.current = true; setBusy(true); setError(''); setMessage('')
    try {
      await activateOrganizationContract(organization.id, { planId, seatLimit: Number(seats), days: Number(days), amount: Number(amount), proposalRef: reference.trim(), scopeNotes: notes.trim() })
      if (mounted.current) { setConfirmed(false); setMessage('Đã kích hoạt theo hợp đồng.'); setUncertain(true); setRows(null); setAttempt(x => x + 1) }
    } catch (failure) { if (mounted.current) { setUncertain(true); setConfirmed(false); setError((failure instanceof Error ? failure.message : 'Chưa xác nhận được kết quả.') + ' Hãy tải lại hợp đồng để kiểm tra trước khi gửi tiếp.') } }
    finally { lock.current = false; if (mounted.current) setBusy(false) }
  }
  return <section className="plans-card"><h2>{organization.name}</h2><h3>Hợp đồng đã ghi nhận</h3>
    {!rows && !error && <p role="status">Đang kiểm tra hợp đồng…</p>}
    {rows && <ul>{rows.map(row => <li key={row.id}><strong>{row.proposalRef || row.planId}</strong><p>{row.seatLimit} học viên · {new Date(row.startsAt).toLocaleDateString('vi-VN')} → {new Date(row.endsAt).toLocaleDateString('vi-VN')} · {new Intl.NumberFormat('vi-VN').format(row.amount)} ₫ · {row.status}</p></li>)}</ul>}
    <form onSubmit={event => void submit(event)}><h3>Kích hoạt hợp đồng mới</h3>
      <label>Gói<select disabled={busy} value={planId} onChange={e => setPlanId(e.target.value)}><option value="b2b_annual">Đào tạo hằng năm</option><option value="b2b_pilot">Thí điểm</option></select></label>
      <label>Số học viên<input type="number" min={1} max={100000} value={seats} disabled={busy} onChange={e => setSeats(e.target.value)} /></label>
      <label>Số ngày<input type="number" min={1} max={1100} value={days} disabled={busy} onChange={e => setDays(e.target.value)} /></label>
      <label>Giá trị hợp đồng (VND)<input type="number" min={0} value={amount} disabled={busy} onChange={e => setAmount(e.target.value)} /></label>
      <label>Mã hợp đồng/đề xuất<input maxLength={100} value={reference} disabled={busy} onChange={e => { setReference(e.target.value); setConfirmed(false) }} /></label>
      <label>Phạm vi đào tạo<textarea maxLength={4000} value={notes} disabled={busy} onChange={e => setNotes(e.target.value)} /></label>
      {duplicate && <p role="alert">Mã này đã được ghi nhận. Không gửi lại hợp đồng.</p>}
      <label className="admin-check"><input type="checkbox" checked={confirmed} disabled={busy || uncertain} onChange={e => setConfirmed(e.target.checked)} />Tôi đã xác nhận hợp đồng và quy trình thanh toán, đúng tổ chức và số học viên.</label>
      <button className="plans-primary" disabled={busy || !valid}>{busy ? 'Đang kích hoạt…' : 'Xác nhận kích hoạt theo hợp đồng'}</button>
    </form>
    {(uncertain || error) && <button className="catalog-button" disabled={busy} onClick={() => { setError(''); setRows(null); setAttempt(x => x + 1) }}>Tải lại hợp đồng để kiểm tra</button>}
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
  </section>
}
