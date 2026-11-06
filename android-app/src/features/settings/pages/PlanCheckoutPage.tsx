import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AppScreen } from '../../../components/layout/AppScreen'
import { displayPlanName, formatPlanPrice, planPeriod, usePlanCatalog } from '../plan-catalog'
import { createSubscriptionPayment, getMyOrganization, type MyOrganization } from '../subscriptions.api'
import '../settings.css'
import '../plans.css'

export function PlanCheckoutPage() {
  const [params] = useSearchParams()
  // Key remounts the confirmation when the chosen plan changes.
  return <Checkout key={params.get('plan') ?? ''} planId={params.get('plan') ?? ''} />
}
function Checkout({ planId }: { planId: string }) {
  const { plans, loading, error: catalogError, retry } = usePlanCatalog()
  const plan = plans.find(item => item.id === planId)
  const [organization, setOrganization] = useState<MyOrganization | null>(null)
  const [orgState, setOrgState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  useEffect(() => {
    if (plan?.kind !== 'organization' || !plan.selfServe) return
    const controller = new AbortController()
    void getMyOrganization(controller.signal).then(org => {
      if (!controller.signal.aborted) { setOrganization(org); setOrgState('ready') }
    }).catch(failure => {
      if (!controller.signal.aborted) { setOrgState('error'); setError(failure instanceof Error ? failure.message : 'Chưa tải được tổ chức.') }
    })
    return () => controller.abort()
  }, [plan?.kind, plan?.selfServe])
  async function purchase() {
    if (!plan?.selfServe || lock.current) return
    if (plan.kind === 'organization' && (orgState !== 'ready' || organization?.role !== 'owner')) return
    lock.current = true; setBusy(true); setError('')
    try {
      const payment = await createSubscriptionPayment(plan.id, plan.kind === 'organization' ? organization!.id : undefined)
      window.location.assign(payment.paymentUrl)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Chưa tạo được đơn. Vui lòng kiểm tra trước khi thử lại.') }
    finally { lock.current = false; setBusy(false) }
  }
  const back = plan?.kind === 'organization' ? '/plans?type=business' : '/plans'
  return <AppScreen activeNavigation="profile"><div className="plans-page">
    <Link className="plans-back" to={back}>← Quay lại chọn gói</Link>
    <header className="plans-intro"><p className="plans-eyebrow">{plan?.selfServe === false ? 'GÓI HỢP ĐỒNG' : 'XÁC NHẬN GÓI'}</p><h1>{plan?.selfServe === false ? 'Đào tạo cho doanh nghiệp' : 'Kiểm tra trước khi mua'}</h1></header>
    {loading ? <p role="status">Đang tải gói…</p> : catalogError ? <div role="alert"><p>{catalogError}</p><button className="plans-secondary" onClick={retry}>Thử lại</button></div> : !plan ? <p role="alert">Gói này không còn được cung cấp. Hãy quay lại chọn gói.</p> : <>
      <section className="plans-card"><h2>{displayPlanName(plan)}</h2><p className="plan-price">{formatPlanPrice(plan)}</p><p>Thời hạn: {planPeriod(plan)}{plan.seatLimit !== null ? ` · Tối đa ${plan.seatLimit} học viên` : ''}</p><p>Không tự động gia hạn.</p></section>
      {!plan.selfServe ? <p>Gói này được đăng ký qua hợp đồng với SignBridge. Phạm vi đào tạo và số học viên được thống nhất trước khi ký hợp đồng.</p> : <>
        {plan.kind === 'organization' && <section className="plans-card"><h2>Tổ chức nhận gói</h2>
          {orgState === 'loading' ? <p role="status">Đang kiểm tra tổ chức…</p> : organization ? <><p><strong>{organization.name}</strong></p>{organization.role !== 'owner' && <p>Chủ tổ chức thực hiện mua gói cho các thành viên.</p>}</> : orgState === 'ready' ? <><p>Bạn cần tạo tổ chức trước khi mua gói doanh nghiệp.</p><Link className="plans-link" to={`/settings/organization?plan=${encodeURIComponent(plan.id)}`}>Tạo tổ chức</Link></> : <Link className="plans-link" to="/settings/organization">Kiểm tra tổ chức</Link>}
        </section>}
        <p className="plans-note">Bạn sẽ chuyển sang VNPay để thanh toán. Quyền sử dụng được cập nhật sau khi giao dịch được xác nhận.</p>
        <button className="plans-primary" disabled={busy || plan.kind === 'organization' && (orgState !== 'ready' || organization?.role !== 'owner')} onClick={() => void purchase()}>{busy ? 'Đang tạo đơn…' : 'Tiếp tục đến VNPay'}</button>
      </>}
    </>}
    {error && <p role="alert">{error}</p>}
  </div></AppScreen>
}
