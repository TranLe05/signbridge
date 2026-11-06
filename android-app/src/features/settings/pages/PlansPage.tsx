import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppScreen } from '../../../components/layout/AppScreen'
import { EntitlementPanel } from '../components/EntitlementPanel'
import { getCurrentUser } from '../../auth/auth.service'
import { createSubscriptionPayment, getSubscriptionPlans, saveAccountPreferences, type SubscriptionPlan } from '../subscriptions.api'
import '../settings.css'
import '../plans.css'

export function PlansPage() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([])
  const [kind, setKind] = useState<'personal' | 'business'>('personal')
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly')
  const [organization, setOrganization] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const lock = useRef(false)
  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([getSubscriptionPlans(controller.signal), getCurrentUser()]).then(([rows, user]) => {
      if (controller.signal.aborted) return
      setPlans(rows); setKind(user.accountType || 'personal'); setCycle(user.billingCycle || 'monthly'); setOrganization(user.organizationName || '')
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa tải được gói.') })
    return () => controller.abort()
  }, [attempt])
  const selected = plans.find(plan => plan.accountType === kind && plan.billingCycle === cycle)
  async function proceed(purchase: boolean) {
    if (lock.current || (purchase && !selected?.available)) return
    if (kind === 'business' && !organization.trim()) { setError('Vui lòng nhập tên doanh nghiệp.'); return }
    lock.current = true; setBusy(true); setError(''); setNotice('')
    try {
      await saveAccountPreferences({ accountType: kind, billingCycle: cycle, organizationName: kind === 'business' ? organization.trim() : null })
      if (purchase && selected) {
        const payment = await createSubscriptionPayment(selected.id)
        window.location.assign(payment.paymentUrl)
      } else setNotice('Đã lưu lựa chọn. Quyền trả phí chỉ có hiệu lực sau thanh toán thành công.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Chưa xử lý được yêu cầu.') }
    finally { lock.current = false; setBusy(false) }
  }
  return <AppScreen activeNavigation="profile"><div className="plans-page">
    <header className="plans-header"><Link className="plans-back" to="/settings">←</Link><h1>Chọn gói sử dụng</h1></header>
    <EntitlementPanel showPlansLink={false} />
    {error && <p role="alert">{error} {!plans.length && <button onClick={() => { setError(''); setAttempt(x => x + 1) }}>Tải lại</button>}</p>}
    {!plans.length && !error && <p role="status">Đang tải gói…</p>}
    <fieldset className="plan-selector" disabled={busy}><legend>Loại gói</legend>
      {(['personal', 'business'] as const).map(value => <label key={value}><input type="radio" name="plan-type" checked={kind === value} onChange={() => setKind(value)} />{value === 'personal' ? 'Cá nhân' : 'Doanh nghiệp'}</label>)}
    </fieldset>
    <fieldset className="plan-selector" disabled={busy}><legend>Chu kỳ thanh toán</legend>
      {(['monthly', 'yearly'] as const).map(value => <label key={value}><input type="radio" name="plan-cycle" checked={cycle === value} onChange={() => setCycle(value)} />{value === 'monthly' ? 'Theo tháng' : 'Theo năm'}</label>)}
    </fieldset>
    {kind === 'business' && <label>Tên doanh nghiệp<input className="plan-organization" autoComplete="organization" value={organization} maxLength={150} disabled={busy} onChange={e => setOrganization(e.target.value)} /></label>}
    {selected && <article className="plans-card"><h2>{kind === 'personal' ? 'Cá nhân' : 'Doanh nghiệp'} · {cycle === 'monthly' ? 'Tháng' : 'Năm'}</h2>
      <p className="plan-price">{selected.amount === null ? 'Chưa công bố giá' : new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(selected.amount)}</p>
      <p>Thời hạn {selected.days} ngày. Không tự động gia hạn.</p>
      {kind === 'business' && <p>Gói được ghi nhận cho tài khoản này. Quản lý thành viên và phân quyền tổ chức chưa được phát hành.</p>}
      {!selected.available && <p role="status">Gói chưa mở bán. Bạn vẫn có thể lưu lựa chọn và dùng các chức năng miễn phí.</p>}
      <button className="catalog-button" disabled={!selected.available || busy} onClick={() => void proceed(true)}>{busy ? 'Đang xử lý…' : 'Tiếp tục thanh toán'}</button>
    </article>}
    <button className="catalog-button" disabled={busy || !selected} onClick={() => void proceed(false)}>Lưu lựa chọn gói</button>
    {notice && <p role="status">{notice}</p>}
    <Link className="plans-link" to="/home">Tiếp tục với tài khoản miễn phí</Link>
    <section className="plans-policy"><h2>Quyền sử dụng</h2><p>Quyền trả phí chỉ được kích hoạt khi máy chủ xác minh giao dịch thành công. Chọn gói không thay đổi độ chính xác của nhận diện hay độ đầy đủ của thư viện ký hiệu.</p>
      <Link className="plans-link" to="/contribute">Đóng góp và Reward Pro</Link>
    </section>
  </div></AppScreen>
}
