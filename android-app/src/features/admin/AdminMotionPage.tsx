import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppScreen } from '../../components/layout/AppScreen'
import { listAdminVideos, listMotionJobs, previewAdminVideo, queueMotionJob, reviewAdminVideo, updateMotionJob, type AdminPage, type AdminVideo, type MotionJob, type MotionJobStatus } from './admin.api'
import { MotionDraftPreview } from './MotionDraftPreview'
import './admin.css'
const labels: Record<MotionJobStatus, string> = { queued: 'Đang chờ worker', running: 'Đang xử lý', ready: 'Chờ duyệt motion', published: 'Đã công bố', failed: 'Xử lý thất bại', cancelled: 'Đã hủy / ẩn' }
export function AdminMotionPage() {
  const [tab, setTab] = useState<'videos' | 'jobs'>('videos')
  const [status, setStatus] = useState('accepted')
  const [jobStatus, setJobStatus] = useState('')
  const [q, setQ] = useState('')
  const [region, setRegion] = useState('')
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [videos, setVideos] = useState<AdminPage<AdminVideo> | null>(null)
  const [jobs, setJobs] = useState<AdminPage<MotionJob> | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      const request = tab === 'videos' ? listAdminVideos(status, q, region, page, controller.signal).then(rows => { if (!controller.signal.aborted) setVideos(rows) }) : listMotionJobs(jobStatus, page, controller.signal).then(rows => { if (!controller.signal.aborted) setJobs(rows) })
      void request.catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Chưa tải được dữ liệu.') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [tab, status, q, region, page, jobStatus, attempt])
  function refresh() { setError(''); setLoading(true); setAttempt(x => x + 1) }
  function filter(action: () => void) { action(); setPage(1); setVideos(null); setJobs(null); setLoading(true); setError('') }
  const total = tab === 'videos' ? videos?.totalPages : jobs?.totalPages
  return <AppScreen activeNavigation="profile" wide><div className="admin-page"><Link to="/settings">← Tài khoản</Link><header><h1>Video và chuyển động</h1><p>Lọc video, chuyển thành pose và xem thử trước khi công bố trong từ điển.</p></header>
    <nav className="plans-switch" aria-label="Quản lý nội dung"><button aria-pressed={tab === 'videos'} onClick={() => filter(() => setTab('videos'))}>Video đóng góp</button><button aria-pressed={tab === 'jobs'} onClick={() => filter(() => setTab('jobs'))}>Hàng đợi motion</button></nav>
    {tab === 'videos' ? <div className="admin-filters"><label>Trạng thái<select value={status} onChange={e => filter(() => setStatus(e.target.value))}><option value="accepted">Đã duyệt</option><option value="uploaded">Chờ duyệt</option><option value="in_review">Đang kiểm định</option><option value="rejected">Đã từ chối</option></select></label><label>Tìm ký hiệu<input value={q} maxLength={120} onChange={e => filter(() => setQ(e.target.value))} /></label><label>Vùng<select value={region} onChange={e => filter(() => setRegion(e.target.value))}><option value="">Tất cả</option><option value="north">Miền Bắc</option><option value="south">Miền Nam</option></select></label></div> : <label>Lọc công việc<select value={jobStatus} onChange={e => filter(() => setJobStatus(e.target.value))}><option value="">Tất cả</option>{Object.entries(labels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>}
    <button className="catalog-button" onClick={refresh}>Tải lại trạng thái</button>
    {error && <p role="alert">{error}</p>}{loading && <p role="status">Đang tải…</p>}
    {!loading && tab === 'videos' && !videos?.items.length && <p>Chưa có video phù hợp bộ lọc.</p>}
    {!loading && tab === 'jobs' && !jobs?.items.length && <p>Chưa có công việc phù hợp.</p>}
    <div className="admin-grid">{tab === 'videos' ? videos?.items.map(row => <Video key={`${row.id}:${row.status}:${row.job?.status}`} row={row} onChanged={refresh} />) : jobs?.items.map(job => <Job key={`${job.id}:${job.status}`} job={job} onChanged={refresh} />)}</div>
    <nav className="composition-actions" aria-label="Phân trang quản trị"><button className="catalog-button" disabled={loading || page <= 1} onClick={() => { setLoading(true); setPage(x => x - 1) }}>Trang trước</button><span>{page}/{Math.max(1, total ?? 1)}</span><button className="catalog-button" disabled={loading || !total || page >= total} onClick={() => { setLoading(true); setPage(x => x + 1) }}>Trang sau</button></nav>
    <details><summary>Vận hành worker</summary><p>Hàng đợi chỉ chạy khi worker chuyển video đang hoạt động trên máy xử lý riêng. Video cần được duyệt và người đóng góp phải đồng ý công bố motion. Kết quả không tự công bố; admin cần xem avatar và kiểm tra tay/nghĩa.</p></details>
    <Link className="plans-link" to="/admin/organizations">Quản lý hợp đồng tổ chức</Link>
  </div></AppScreen>
}
function Video({ row, onChanged }: { row: AdminVideo; onChanged: () => void }) {
  const [video, setVideo] = useState('')
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [region, setRegion] = useState(['north', 'south'].includes(row.region) ? row.region : '')
  const [reason, setReason] = useState('')
  const key = useRef(crypto.randomUUID())
  const lock = useRef(false)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void previewAdminVideo(row.id, controller.signal).then(url => { if (!controller.signal.aborted) setVideo(url) }).catch(() => { if (!controller.signal.aborted) setError('Video không còn khả dụng hoặc quyền đồng ý đã thay đổi.') })
    return () => controller.abort()
  }, [open, row.id])
  async function action(kind: 'queue' | 'accepted' | 'rejected') {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    try { if (kind === 'queue') await queueMotionJob(row.id, region, key.current); else await reviewAdminVideo(row.id, kind, key.current, reason); if (mounted.current) onChanged() }
    catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : 'Chưa xử lý được video.') }
    finally { lock.current = false; if (mounted.current) setBusy(false) }
  }
  return <article className="plans-card"><h2>{row.meaning}</h2><p>{row.region || 'Chưa xác định vùng'} · {row.motionConsent ? 'Có đồng ý công bố motion' : 'Chưa đồng ý công bố motion'}</p>
    <button className="catalog-button" onClick={() => { setOpen(x => !x); setVideo(''); setError('') }}>{open ? 'Đóng video' : 'Xem video riêng tư'}</button>
    {open && (video ? <video className="admin-video" controls playsInline src={video} /> : !error && <p role="status">Đang tải video…</p>)}
    {row.status === 'accepted' ? row.job ? <p>Công việc: {labels[row.job.status]}</p> : <><label>Vùng của motion<select value={region} disabled={busy} onChange={e => setRegion(e.target.value)}><option value="">Chọn vùng</option><option value="north">Miền Bắc</option><option value="south">Miền Nam</option></select></label><button className="plans-primary" disabled={busy || !row.motionConsent || !region} onClick={() => void action('queue')}>{busy ? 'Đang tạo…' : 'Chuyển video thành motion'}</button></> : ['uploaded', 'in_review'].includes(row.status) && <><label>Ghi chú kiểm định<textarea maxLength={2000} value={reason} disabled={busy} onChange={e => setReason(e.target.value)} /></label><p>Cần xem video và kiểm tra đúng nghĩa trước khi duyệt.</p><button className="plans-primary" disabled={busy || !video || row.ownVideo} onClick={() => void action('accepted')}>Duyệt video</button><button className="plans-secondary" disabled={busy || row.ownVideo || !reason.trim()} onClick={() => void action('rejected')}>Từ chối video</button>{row.ownVideo && <p>Không thể tự duyệt video của mình.</p>}</>}
    {error && <p role="alert">{error}</p>}
  </article>
}
function Job({ job, onChanged }: { job: MotionJob; onChanged: () => void }) {
  const [preview, setPreview] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  const [viewed, setViewed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const lock = useRef(false)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  async function action(kind: 'publish' | 'retry' | 'cancel') {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    try { await updateMotionJob(job.id, kind); if (mounted.current) onChanged() }
    catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : 'Chưa cập nhật được motion.') }
    finally { lock.current = false; if (mounted.current) setBusy(false) }
  }
  return <article className="plans-card"><h2>{job.meaning || 'Chuyển động'}</h2><strong>{labels[job.status]}</strong><p>Mã: {job.id}</p><p>Vùng: {job.region} · Lượt xử lý: {job.attempts}</p>{job.errorCode && <p role="status">{job.errorCode}</p>}{job.warnings.length > 0 && <details><summary>Cảnh báo chất lượng</summary><ul>{job.warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul></details>}
    {['ready', 'published'].includes(job.status) && <><button className="catalog-button" onClick={() => setPreview(x => !x)}>{preview ? 'Đóng xem thử' : 'Xem thử avatar'}</button>{preview && <MotionDraftPreview jobId={job.id} onViewed={setViewed} />}</>}
    {job.status === 'ready' && <><label className="admin-check"><input type="checkbox" checked={reviewed} disabled={busy || !preview || !viewed} onChange={e => setReviewed(e.target.checked)} />Tôi đã xem và xác nhận tay, nghĩa và vùng ký hiệu phù hợp.</label><button className="plans-primary" disabled={busy || !preview || !viewed || !reviewed} onClick={() => void action('publish')}>Công bố trong từ điển</button></>}
    {['failed', 'cancelled'].includes(job.status) && <button className="plans-secondary" disabled={busy} onClick={() => void action('retry')}>Xếp hàng xử lý lại</button>}
    {!['failed', 'cancelled'].includes(job.status) && (confirm ? <div><p>{job.status === 'published' ? 'Ẩn motion này khỏi từ điển?' : 'Hủy công việc này?'}</p><button className="plans-secondary" disabled={busy} onClick={() => void action('cancel')}>Xác nhận</button><button className="plans-link" disabled={busy} onClick={() => setConfirm(false)}>Quay lại</button></div> : <button className="plans-link" disabled={busy} onClick={() => setConfirm(true)}>{job.status === 'published' ? 'Ẩn motion' : 'Hủy công việc'}</button>)}
    {error && <p role="alert">{error}</p>}
  </article>
}
