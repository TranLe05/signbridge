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
          <h2 id="plans-options-title">Quyền lợi và chính sách sử dụng</h2>

          <article className="plans-card" aria-labelledby="free-title">
            <h3 id="free-title">Free — Miễn phí</h3>
            <p>Phù hợp để bắt đầu làm quen và học ký hiệu trên SignBridge.</p>
            <ul className="plans-benefits">
              <li>Tra cứu các ký hiệu hiện có trong Từ điển SignBridge.</li>
              <li>Học và ôn tập với Flashcard cơ bản, theo phạm vi dữ liệu đã phát hành.</li>
              <li>Thử nghiệm Ký hiệu → Văn bản theo những lớp mà mô hình hiện hỗ trợ; kết quả có thể sai.</li>
              <li>Văn bản → Ký hiệu đang thử nghiệm và hiện không giới hạn <strong>số lượt tra cứu</strong>; chỉ các từ/cụm có motion mới phát được avatar.</li>
            </ul>
            <p><strong>Hạn mức:</strong> Hạn mức dành cho Ký hiệu → Văn bản và Flashcard đang được hoàn thiện phía máy chủ. Chưa có số lượt/ngày hoặc kỳ đặt lại chính thức để công bố.</p>
          </article>

          <article className="plans-card" aria-labelledby="pro-title">
            <h3 id="pro-title">Paid Pro — Dự kiến mở đăng ký</h3>
            <p>Gói trả phí <strong>chưa mở bán</strong>. Những quyền lợi dưới đây là <strong>định hướng sản phẩm</strong>, chưa phải tính năng đang được cấp cho tài khoản:</p>
            <ul className="plans-benefits">
              <li>Hạn mức cao hơn cho nhận diện Ký hiệu → Văn bản và Flashcard, theo chính sách sử dụng hợp lý sẽ công bố.</li>
              <li>Trải nghiệm không quảng cáo nếu SignBridge triển khai quảng cáo trong tương lai.</li>
              <li>Nội dung học, luyện tập nâng cao và gói tình huống/chuyên môn khi được phát hành.</li>
              <li>Thống kê và lịch sử học tập nâng cao; cá nhân hóa, phản hồi AI nâng cao theo lộ trình.</li>
            </ul>
            <p id="paid-pro-availability" role="status"><strong>Chưa thể mua gói:</strong> Thanh toán chưa kết nối hoàn chỉnh với Backend. Giá bán chính thức, thời hạn, gia hạn, hủy gói và hoàn tiền sẽ được công bố rõ trước khi mở thanh toán.</p>
            <button className="catalog-button" type="button" disabled aria-describedby="paid-pro-availability">
              Đăng ký Paid Pro — Chưa mở
            </button>
            <p>Quyền Paid Pro chỉ được kích hoạt sau khi Backend xác minh giao dịch thành công và trả về thời hạn quyền sử dụng. Không cấp quyền dựa vào giao diện hoặc trang chuyển hướng thanh toán.</p>
          </article>

          <article className="plans-card" aria-labelledby="reward-title">
            <h3 id="reward-title">Reward Pro — Quyền thưởng đóng góp</h3>
            <p>Khác với Paid Pro, Reward Pro được cấp bằng điểm đóng góp: video cần được gửi với sự đồng ý phù hợp và qua kiểm duyệt trước khi có thể nhận điểm.</p>
            <ul className="plans-benefits">
              <li>Quy tắc hiện tại ở Backend: mỗi video được chấp nhận có thể nhận 10 điểm trong giới hạn chương trình thí điểm.</li>
              <li>Mốc đổi theo cấu hình Backend hiện tại: 50 điểm để nhận 30 ngày Reward Pro.</li>
              <li>Số dư, mức điểm đổi và thời hạn thực tế phải đọc từ Backend; không bảo đảm cộng điểm ngay khi tải video lên.</li>
            </ul>
            <Link className="plans-link" to="/contribute">Xem quy trình đóng góp và điểm thưởng</Link>
            <p>Việc đổi điểm trên giao diện đang chờ hoàn thiện và nghiệm thu; không đồng nghĩa đã mua hoặc kích hoạt Paid Pro.</p>
          </article>

          <section className="plans-policy" aria-labelledby="plans-policy-title">
            <h2 id="plans-policy-title">Điều cần biết trước khi đăng ký</h2>
            <ul className="plans-benefits">
              <li>Chỉ những quyền đang hiển thị trong mục <strong>Quyền sử dụng hiện tại</strong> và được Backend xác nhận mới có hiệu lực.</li>
              <li>Không tự động gia hạn hoặc thu tiền khi chức năng thanh toán chưa mở. Chính sách gia hạn, hủy và hoàn tiền phải được công bố trước khi nhận thanh toán.</li>
              <li>Đăng ký Pro không bảo đảm độ chính xác nhận diện hoặc dịch ngữ pháp VSL. Các tính năng thử nghiệm luôn cần người dùng kiểm tra kết quả.</li>
            </ul>
          </section>
        </section>
      </div>
    </AppScreen>
  )
}
