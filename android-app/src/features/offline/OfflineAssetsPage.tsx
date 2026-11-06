import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppScreen } from '../../components/layout/AppScreen'
import { clearOfflineAssets, downloadOfflineAssets, loadOfflineManifest, offlineAssetsReady, type OfflineManifest } from './offline-assets'
import '../settings/plans.css'
export function OfflineAssetsPage() {
  const [manifest, setManifest] = useState<OfflineManifest | null>(null)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [notice, setNotice] = useState('')
  const controller = useRef<AbortController | null>(null)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; controller.current?.abort() } }, [])
  useEffect(() => {
    const current = new AbortController()
    void loadOfflineManifest(current.signal).then(async data => { const available = await offlineAssetsReady(data); if (!current.signal.aborted) { setManifest(data); setReady(available) } }).catch(failure => { if (!current.signal.aborted) setError(failure instanceof Error ? failure.message : 'Chưa tải được tài nguyên.') })
    return () => current.abort()
  }, [attempt])
  async function download() {
    if (!manifest || controller.current) return
    const current = new AbortController(); controller.current = current; setBusy(true); setError(''); setProgress(0); setNotice('')
    try { await downloadOfflineAssets(manifest, current.signal, (loaded, total) => { if (mounted.current) setProgress(Math.round(loaded / total * 100)) }); if (mounted.current) { setReady(true); setNotice('Đã tải và kiểm tra đủ tài nguyên. Hãy mở camera ngoại tuyến khi không có mạng.') } }
    catch (failure) { if (mounted.current) setError(current.signal.aborted ? 'Đã hủy tải tài nguyên.' : failure instanceof Error ? failure.message : 'Chưa tải đủ tài nguyên.') }
    finally { controller.current = null; if (mounted.current) setBusy(false) }
  }
  async function remove() { if (busy) return; try { await clearOfflineAssets(); setReady(false); setNotice('Đã xóa tài nguyên ngoại tuyến trên thiết bị này.') } catch { setError('Chưa xóa được tài nguyên.') } }
  const size = manifest ? (manifest.entries.reduce((sum, entry) => sum + entry.size, 0) / 1024 / 1024).toFixed(1) : null
  return <AppScreen activeNavigation="profile"><div className="plans-page"><Link to="/settings">← Tài khoản</Link><h1>Dùng camera ngoại tuyến</h1><p>Tải mô hình và bộ xử lý camera trước khi mất mạng. Chỉ lưu tài nguyên công khai; video camera, lịch sử, tiến độ và tài khoản không được lưu trong bộ nhớ đệm này.</p>
    {manifest && <section className="plans-card"><p>Dung lượng tải: {size} MB</p><p>{ready ? 'Đã có tài nguyên trên thiết bị.' : 'Cần tải đủ tài nguyên để sử dụng ngoại tuyến.'}</p><button className="plans-primary" disabled={busy} onClick={() => void download()}>{busy ? `Đang tải ${progress}%` : ready ? 'Tải lại và kiểm tra tài nguyên' : 'Tải tài nguyên ngoại tuyến'}</button>{busy && <button className="plans-secondary" onClick={() => controller.current?.abort()}>Hủy tải</button>}<button className="plans-link" disabled={busy} onClick={() => void remove()}>Xóa tài nguyên đã tải</button></section>}
    {!manifest && !error && <p role="status">Đang kiểm tra tài nguyên…</p>}
    {error && <p role="alert">{error}<button className="catalog-button" disabled={busy} onClick={() => { setError(''); setAttempt(x => x + 1) }}>Kiểm tra lại</button></p>}
    {notice && <p role="status">{notice}</p>}<Link className="plans-primary" to="/offline/camera">Mở camera trên thiết bị</Link><p>Nhận diện chỉ hỗ trợ các từ mô hình đã học. Chuyển cú pháp câu, học theo tài khoản, tải video mới và gửi phản hồi vẫn cần mạng. Trình duyệt có thể tự dọn tài nguyên khi thiếu dung lượng.</p>
  </div></AppScreen>
}
