import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AppScreen } from '../../../components/layout/AppScreen'
import { EntitlementPanel } from '../components/EntitlementPanel'
import { createOrganization, createSubscriptionPayment, getMyOrganization, getSubscriptionPlans, type MyOrganization, type SubscriptionPlan } from '../subscriptions.api'
import '../settings.css'
import '../plans.css'

export function PlansPage() {
  const [params] = useSearchParams()
  const [plans, setPlans] = useState<SubscriptionPlan[]>([])
  const [kind, setKind] = useState<'individual' | 'organization'>(() => params.get('type') === 'business' ? 'organization' : 'individual')
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>(() => params.get('cycle') === 'yearly' ? 'yearly' : 'monthly')
  const [organization, setOrganization] = useState<MyOrganization | null>(null)
  const [organizationName, setOrganizationName] = useState('')
  const [orgReady, setOrgReady] = useState(false)
  const [orgError, setOrgError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const lock = useRef(false)
  useEffect(() => {
    const controller = new AbortController()
    void getSubscriptionPlans(controller.signal).then(rows => {
      if (!controller.signal.aborted) setPlans(rows)
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa tải được gói.') })
    void getMyOrganization(controller.signal).then(org => {
      if (!controller.signal.aborted) { setOrganization(org); setOrgReady(true) }
    }).catch(e => { if (!controller.signal.aborted) setOrgError(e instanceof Error ? e.message : 'Chưa tải được tổ chức.') })
    return () => controller.abort()
  }, [attempt])
  const matching = plans.filter(plan => plan.kind === kind && (cycle === 'yearly' ? plan.days >= 300 : plan.days < 300))
  async function makeOrganization() {
    if (lock.current || organizationName.trim().length < 2 || !orgReady) return
    lock.current = true; setBusy(true); setError('')
    try {
      await createOrganization(organizationName)
      const org = await getMyOrganization(new AbortController().signal)
      setOrganization(org)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chưa tạo được tổ chức.')
      // A timed-out POST may have succeeded. Require a fresh GET before retry.
      setOrgReady(false)
    } finally { lock.current = false; setBusy(false) }
  }
  async function purchase(plan: SubscriptionPlan) {
    if (lock.current || !plan.selfServe) return
    if (plan.kind === 'organization' && (!orgReady || !organization || organization.role !== 'owner')) return
    lock.current = true; setBusy(true); setError('')
    try {
      const payment = await createSubscriptionPayment(plan.id, plan.kind === 'organization' ? organization!.id : undefined)
      window.location.assign(payment.paymentUrl)
    } catch (e) { setError(e instanceof Error ? e.message : 'Chưa tạo được đơn. Vui lòng kiểm tra trước khi thử lại.') }
    finally { lock.current = false; setBusy(false) }
  }
  return <AppScreen activeNavigation="profile"><div className="plans-page">
    <header className="plans-header"><Link className="plans-back" to="/settings" aria-label="Về cài đặt">←</Link><h1>Chọn gói sử dụng</h1></header>
    <EntitlementPanel showPlansLink={false} />
    {error && <p role="alert">{error}</p>}
    {!plans.length && !error && <p role="status">Đang tải gói…</p>}
    <fieldset className="plan-selector" disabled={busy}><legend>Loại gói</legend>
      {(['individual', 'organization'] as const).map(value => <label key={value}><input type="radio" name="plan-type" checked={kind === value} onChange={() => setKind(value)} />{value === 'individual' ? 'Cá nhân' : 'Doanh nghiệp'}</label>)}
    </fieldset>
    <fieldset className="plan-selector" disabled={busy}><legend>Thời hạn</legend>
      {(['monthly', 'yearly'] as const).map(value => <label key={value}><input type="radio" name="plan-cycle" checked={cycle === value} onChange={() => setCycle(value)} />{value === 'monthly' ? 'Theo tháng / thí điểm' : 'Theo năm'}</label>)}
    </fieldset>
    {kind === 'organization' && <section className="plans-card"><h2>Tổ chức của bạn</h2>
      {orgError && <p role="alert">{orgError}</p>}
      {!orgReady && !orgError && <p role="status">Đang kiểm tra tổ chức…</p>}
      {organization ? <><strong>{organization.name}</strong><p>{organization.role === 'owner' ? 'Chủ tổ chức' : 'Thành viên'} · {organization.seatsUsed} học viên{organization.seatLimit !== null ? ` / ${organization.seatLimit}` : ''}</p>
        {organization.role === 'owner' && organization.joinCode && <p>Mã tham gia: <strong>{organization.joinCode}</strong></p>}
      </> : orgReady && <><label>Tên doanh nghiệp<input className="plan-organization" autoComplete="organization" value={organizationName} maxLength={200} disabled={busy} onChange={e => setOrganizationName(e.target.value)} /></label>
        <button className="catalog-button" disabled={busy || organizationName.trim().length < 2} onClick={() => void makeOrganization()}>Tạo tổ chức</button></>}
    </section>}
    {!!plans.length && !matching.length && <p role="status">Hệ thống chưa cung cấp gói {kind === 'individual' ? 'cá nhân' : 'doanh nghiệp'} theo thời hạn này. Hãy chọn thời hạn khác.</p>}
    {matching.map(plan => <article className="plans-card" key={plan.id}><h2>{plan.label}</h2>
      <p className="plan-price">{new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(plan.amount)}</p>
      <p>Thời hạn {plan.days} ngày.{plan.seatLimit !== null ? ` Tối đa ${plan.seatLimit} học viên.` : ''} Không tự động gia hạn.</p>
      {plan.selfServe ? <><button className="catalog-button" disabled={busy || plan.kind === 'organization' && (!orgReady || organization?.role !== 'owner')}
        onClick={() => void purchase(plan)}>{busy ? 'Đang xử lý…' : 'Tiếp tục thanh toán'}</button>
        {plan.kind === 'organization' && organization?.role !== 'owner' && <p>Chủ tổ chức thực hiện mua gói. Nếu chưa có tổ chức, hãy tạo trước.</p>}
      </> : <p>Gói qua hợp đồng, không thanh toán trực tiếp trong ứng dụng. Liên hệ SignBridge để thống nhất phạm vi và số học viên.</p>}
    </article>)}
    <button className="catalog-button" disabled={busy} onClick={() => { setError(''); setOrgError(''); setOrgReady(false); setAttempt(x => x + 1) }}>Tải lại thông tin gói và tổ chức</button>
    <Link className="plans-link" to="/home">Tiếp tục dùng các chức năng miễn phí</Link>
    <section className="plans-policy"><h2>Quyền sử dụng</h2><p>Máy chủ xác minh giao dịch và quyền tổ chức. Chọn gói hoặc quay lại từ trang thanh toán chưa đồng nghĩa đã được cấp quyền.</p>
      <Link className="plans-link" to="/contribute">Đóng góp và Reward Pro</Link>
    </section>
  </div></AppScreen>
}
