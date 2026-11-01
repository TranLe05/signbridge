import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DataSummaryPanel } from '../components/DataSummaryPanel'
import { SettingsSubpage } from '../components/SettingsSubpage'
import { useCameraPermission } from '../use-camera-permission'

export function PrivacySettingsPage() {
  const cameraPermission = useCameraPermission()
  const [showSummary, setShowSummary] = useState(false)
  return (
    <SettingsSubpage title="Quyền riêng tư">
      <section className="settings-detail-card" aria-labelledby="privacy-camera">
        <h2 id="privacy-camera">Quyền camera</h2>
        <p>Trạng thái: {cameraPermission}</p>
        <p>Ứng dụng chỉ yêu cầu quyền khi bạn mở camera. Bạn có thể đổi quyền trong cài đặt trình duyệt.</p>
        <Link className="settings-detail__link" to="/camera">Mở Camera</Link>
      </section>
      <section className="settings-detail-card" aria-labelledby="privacy-video">
        <h2 id="privacy-video">Video đóng góp</h2>
        <p>Các mục đích lưu trữ, kiểm định chất lượng, huấn luyện mô hình và sử dụng thương mại được trình bày riêng.</p>
        <p>Đồng ý một mục đích không tự động đồng ý những mục đích khác. Xem chính sách và lựa chọn trước khi gửi video.</p>
        <Link className="settings-detail__link" to="/contribute">Xem phần đóng góp</Link>
        <details className="data-summary-disclosure" onToggle={event => setShowSummary(event.currentTarget.open)}>
          <summary>Thống kê dữ liệu của tôi</summary>
          {showSummary && <DataSummaryPanel />}
        </details>
      </section>
      <section className="settings-detail-card" aria-labelledby="privacy-device">
        <h2 id="privacy-device">Cài đặt trên thiết bị</h2>
        <p>Phụ đề, cỡ chữ và tốc độ phát được lưu trong trình duyệt trên thiết bị đang dùng.</p>
      </section>
    </SettingsSubpage>
  )
}
