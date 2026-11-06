import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { AppScreen } from '../../../components/layout/AppScreen'
import { displayPlanName, formatPlanPrice, planPeriod, usePlanCatalog } from '../plan-catalog'
import '../settings.css'
import '../plans.css'

export function PlansPage() {
  const [params, setParams] = useSearchParams()
  const business = params.get('type') === 'business'
  const yearly = params.get('cycle') === 'yearly'
  const { plans, error, loading, retry } = usePlanCatalog()
  const matching = plans.filter(plan => plan.kind === (business ? 'organization' : 'individual') && (yearly ? plan.days >= 300 : plan.days < 300))
  function select(key: string, value: string) {
    setParams(current => { const next = new URLSearchParams(current); next.set(key, value); return next }, { replace: true })
  }
  return <AppScreen activeNavigation="profile" wide><div className="plans-page">
    <nav className="plans-topbar" aria-label="Điều hướng gói">
      <Link className="plans-back" to="/settings"><ArrowLeft size={18} /> Tài khoản</Link>
      <Link className="plans-link" to="/settings/subscription">Gói của tôi</Link>
    </nav>
    <header className="plans-intro"><p className="plans-eyebrow">SIGNBRIDGE</p><h1>Chọn gói phù hợp với bạn</h1><p>Học và giao tiếp bằng ký hiệu, theo nhu cầu của bạn.</p></header>
    <nav className="plans-switch" aria-label="Đối tượng sử dụng">
      <button type="button" aria-pressed={!business} onClick={() => select('type', 'personal')}>Cá nhân</button>
      <button type="button" aria-pressed={business} onClick={() => select('type', 'business')}>Doanh nghiệp</button>
    </nav>
    <div className="plans-cycle" role="group" aria-label="Thời hạn gói">
      <button type="button" aria-pressed={!yearly} onClick={() => select('cycle', 'monthly')}>Theo tháng</button>
      <button type="button" aria-pressed={yearly} onClick={() => select('cycle', 'yearly')}>Theo năm</button>
    </div>
    {loading && <p role="status" className="plans-message">Đang tải các gói…</p>}
    {error && <section role="alert" className="plans-message"><h2>Chưa tải được gói nâng cấp</h2><p>{error}</p><button className="plans-secondary" onClick={retry}>Thử lại</button></section>}
    <div className="plans-grid">
      {!business && <article className="plans-card"><span className="plan-badge">Bắt đầu tại đây</span><h2>Miễn phí</h2><p>Khám phá ký hiệu mỗi ngày.</p><p className="plan-price">0 ₫<small> / không giới hạn thời hạn</small></p><Link className="plans-secondary" to="/home">Tiếp tục miễn phí</Link>
        <ul className="plans-benefits">{['Tra từ điển ký hiệu', 'Xem video và motion có sẵn', 'Học các chủ đề miễn phí'].map(item => <li key={item}><Check size={17} aria-hidden="true" />{item}</li>)}</ul>
      </article>}
      {!loading && !error && matching.map(plan => <article className="plans-card plans-card--featured" key={plan.id}>
        <span className="plan-badge">{business ? 'Dành cho đội ngũ' : 'Học nhiều hơn'}</span><h2>{displayPlanName(plan)}</h2>
        <p>{business ? 'Học ký hiệu cùng tổ chức của bạn.' : 'Mở rộng nội dung học và luyện tập.'}</p>
        <p className="plan-price">{formatPlanPrice(plan)}<small> / {planPeriod(plan)}</small></p>
        <Link className="plans-primary" to={`/plans/checkout?plan=${encodeURIComponent(plan.id)}`}>{plan.selfServe ? 'Chọn gói' : 'Xem gói hợp đồng'}<ArrowRight size={17} /></Link>
        <ul className="plans-benefits"><li><Check size={17} aria-hidden="true" />{business ? 'Quyền học dành cho thành viên tổ chức' : 'Thêm chủ đề học và luyện tập'}</li><li><Check size={17} aria-hidden="true" />{plan.seatLimit !== null ? `Tối đa ${plan.seatLimit} học viên` : business ? 'Quy mô theo hợp đồng' : 'Sử dụng trên tài khoản cá nhân'}</li><li><Check size={17} aria-hidden="true" />Không tự động gia hạn</li></ul>
      </article>)}
    </div>
    {!loading && !error && !matching.length && <p className="plans-message" role="status">Chưa có gói {business ? 'doanh nghiệp' : 'cá nhân'} theo {yearly ? 'năm' : 'tháng'}. Bạn có thể chọn thời hạn khác.</p>}
    <footer className="plans-footer"><Link className="plans-link" to="/settings/organization">Quản lý tổ chức</Link><span>Giá và thời hạn được xác nhận trước khi thanh toán.</span></footer>
  </div></AppScreen>
}
