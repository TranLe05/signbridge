import { getRecognitionAdapter } from '../../recognition/recognition.adapter'
import packageManifest from '../../../../package.json?raw'
import { SettingsSubpage } from '../components/SettingsSubpage'

function readAppVersion(): string {
  try {
    const metadata: unknown = JSON.parse(packageManifest)

    if (
      typeof metadata === 'object' &&
      metadata !== null &&
      'version' in metadata &&
      typeof metadata.version === 'string' &&
      metadata.version.trim()
    ) {
      return metadata.version
    }
  } catch {
    // Dùng trạng thái chưa xác định nếu metadata không hợp lệ.
  }

  return 'Chưa xác định'
}

export function AboutSettingsPage() {
  const processingMode = getRecognitionAdapter()?.processingMode
  return (
    <SettingsSubpage title="Thông tin ứng dụng">
      <section className="settings-detail-card" aria-labelledby="about-signbridge">
        <h2 id="about-signbridge">SignBridge</h2>
        <p>Học và tra cứu ký hiệu.</p>
        <p>Phiên bản: {readAppVersion()}</p>
      </section>
      <details className="settings-detail-card">
        <summary>Thông tin kỹ thuật</summary>
        <p>Xử lý nhận diện: {processingMode === 'on_device' ? 'Trên thiết bị' : processingMode === 'server' ? 'Máy chủ' : 'Chưa cấu hình'}.</p>
        <p>{processingMode === 'on_device' ? 'Mô hình nhận diện chạy trong trình duyệt trên thiết bị.' : processingMode === 'server' ? 'Mô hình nhận diện được xử lý trên máy chủ.' : 'Mở Camera để kiểm tra khả năng nhận diện.'}</p>
      </details>
    </SettingsSubpage>
  )
}
