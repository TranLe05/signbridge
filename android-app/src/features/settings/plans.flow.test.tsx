import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { PlansPage } from './pages/PlansPage'
import { PlanCheckoutPage } from './pages/PlanCheckoutPage'
import { usePlanCatalog } from './plan-catalog'

vi.mock('./plan-catalog', async original => ({ ...await original<object>(), usePlanCatalog: vi.fn() }))
const plans = [
  { id: 'pro_1m', kind: 'individual' as const, label: 'Pro 1 Month', amount: 79000, days: 30, seatLimit: null, selfServe: true },
  { id: 'b2b_pilot', kind: 'organization' as const, label: 'B2B Pilot Plan', amount: 1490000, days: 30, seatLimit: 25, selfServe: true },
  { id: 'b2b_annual', kind: 'organization' as const, label: 'Annual Training Contract', amount: 24000000, days: 365, seatLimit: null, selfServe: false },
]
const render = (path: string, page = <PlansPage />) => renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>)
beforeEach(() => vi.mocked(usePlanCatalog).mockReturnValue({ plans, loading: false, error: '', retry: vi.fn() }))

describe('separate selection, checkout and account screens', () => {
  it('shows personal comparison and navigates to confirmation without inline account/forms', () => {
    const html = render('/plans')
    expect(html).toContain('SignBridge Pro')
    expect(html).toContain('/plans/checkout?plan=pro_1m')
    expect(html).toContain('Gói của tôi')
    expect(html).not.toContain('Reward Pro')
    expect(html).not.toContain('Điểm đóng góp')
    expect(html).not.toContain('Tên doanh nghiệp')
    expect(html).not.toContain('Tiếp tục đến VNPay')
    expect(html).not.toContain('Doanh nghiệp thí điểm')
  })
  it('selects business annual independently and never invents personal yearly pricing', () => {
    const business = render('/plans?type=business&cycle=yearly')
    expect(business).toContain('Đào tạo hằng năm')
    expect(business).toContain('Xem gói hợp đồng')
    expect(business).not.toContain('SignBridge Pro')
    const personal = render('/plans?cycle=yearly')
    expect(personal).toContain('Chưa có gói cá nhân theo năm')
    expect(personal).not.toContain('/plans/checkout?plan=pro_1m')
  })
  it('old-BE unavailability offers retry/free use without prices or a purchase link', () => {
    vi.mocked(usePlanCatalog).mockReturnValue({ plans: [], loading: false, error: 'Dịch vụ gói này chưa sẵn sàng.', retry: vi.fn() })
    const html = render('/plans')
    expect(html).toContain('Thử lại')
    expect(html).toContain('Tiếp tục miễn phí')
    expect(html).not.toContain('/plans/checkout?plan=')
    expect(html).not.toContain('79.000')
  })
  it('checkout requires explicit confirmation; contract annual has no VNPay action', () => {
    const personal = render('/plans/checkout?plan=pro_1m', <PlanCheckoutPage />)
    expect(personal).toContain('Kiểm tra trước khi mua')
    expect(personal).toContain('Tiếp tục đến VNPay')
    expect(personal).not.toContain('Tổ chức nhận gói')
    const contract = render('/plans/checkout?plan=b2b_annual', <PlanCheckoutPage />)
    expect(contract).toContain('Gói này được đăng ký qua hợp đồng')
    expect(contract).not.toContain('Tiếp tục đến VNPay')
  })
  it('an unknown/deleted plan cannot create a checkout', () => {
    const html = render('/plans/checkout?plan=obsolete', <PlanCheckoutPage />)
    expect(html).toContain('Gói này không còn được cung cấp')
    expect(html).not.toContain('Tiếp tục đến VNPay')
  })
})
