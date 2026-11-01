import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import { EntitlementPanel } from '../components/EntitlementPanel'

import '../settings.css'
import '../plans.css'

export function PlansPage() {
  return (
    <AppScreen activeNavigation="profile">
      <div className="plans-page">
        <header className="plans-header">
          <Link className="plans-back" to="/settings" aria-label="Về Tài khoản và Cài đặt">
            <ChevronLeft size={22} aria-hidden="true" />
          </Link>
          <h1>Gói và quyền sử dụng</h1>
        </header>

        <EntitlementPanel showPlansLink={false} />

        <section className="plans-options" aria-labelledby="plans-options-title">
          <h2 id="plans-options-title">Tìm hiểu các gói</h2>
          <article className="plans-card">
            <h3>Free</h3>
            <p>Dành cho trải nghiệm và học ký hiệu cơ bản.</p>
            <p>Nhận diện và Flashcard có hạn mức sử dụng. Hạn mức cụ thể của tài khoản hiện chưa có thông tin.</p>
          </article>

          <article className="plans-card">
            <h3>Paid Pro</h3>
            <p>Gói trả phí. Quyền và thời hạn chỉ được cập nhật sau khi giao dịch được xác nhận.</p>
            <p id="paid-pro-availability">Đăng ký gói hiện chưa khả dụng. Giá và quyền lợi chi tiết sẽ hiển thị khi gói được mở đăng ký.</p>
            <button className="catalog-button" type="button" disabled aria-describedby="paid-pro-availability">
              Đăng ký Paid Pro — Chưa khả dụng
            </button>
          </article>

          <article className="plans-card">
            <h3>Reward Pro</h3>
            <p>Quyền thưởng từ đóng góp cộng đồng, được ghi nhận riêng với gói trả phí.</p>
            <Link className="plans-link" to="/contribute">Xem điểm và đóng góp</Link>
          </article>
          <p className="plans-note">Văn bản → Ký hiệu đang thử nghiệm và không giới hạn số lượt tra cứu. Kết quả cần được kiểm tra trước khi sử dụng.</p>
        </section>
      </div>
    </AppScreen>
  )
}
