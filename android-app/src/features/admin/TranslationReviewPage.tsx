import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppScreen } from '../../components/layout/AppScreen'
import { decideTranslationReview, listTranslationReviews, type AdminPage, type TranslationReviewItem } from './admin.api'
import './admin.css'
export function TranslationReviewPage() {
  const [status, setStatus] = useState('pending')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<AdminPage<TranslationReviewItem> | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void listTranslationReviews(status, page, controller.signal).then(rows => { if (!controller.signal.aborted) setData(rows) }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Chưa tải được đề xuất.') })
    return () => controller.abort()
  }, [status, page, attempt])
  function reload() { setData(null); setError(''); setAttempt(x => x + 1) }
  return <AppScreen activeNavigation="profile" wide><div className="admin-page"><Link to="/settings">← Tài khoản</Link><h1>Duyệt câu chuyển đổi</h1><p>Chỉ duyệt khi đã kiểm tra nghĩa và cú pháp ký hiệu. Bình chọn không tự trở thành bản dịch chính thức; bản được duyệt áp dụng cho đúng câu này.</p>
    <label>Trạng thái<select value={status} onChange={e => { setStatus(e.target.value); setPage(1); setData(null); setError('') }}><option value="pending">Chờ duyệt</option><option value="approved">Đã duyệt</option><option value="rejected">Đã từ chối</option></select></label><button className="catalog-button" onClick={reload}>Tải lại</button>
    {error && <p role="alert">{error}</p>}{!data && !error && <p role="status">Đang tải…</p>}{data && !data.items.length && <p>Chưa có đề xuất phù hợp.</p>}
    <div className="admin-grid">{data?.items.map(item => <Review key={`${item.id}:${item.status}:${item.reviewedGloss}`} item={item} onChanged={reload} />)}</div>
    <nav className="composition-actions"><button className="catalog-button" disabled={page === 1} onClick={() => { setData(null); setPage(x => x - 1) }}>Trang trước</button><span>{page}/{Math.max(1, data?.totalPages ?? 1)}</span><button className="catalog-button" disabled={!data || page >= data.totalPages} onClick={() => { setData(null); setPage(x => x + 1) }}>Trang sau</button></nav>
  </div></AppScreen>
}
function Review({ item, onChanged }: { item: TranslationReviewItem; onChanged: () => void }) {
  const [gloss, setGloss] = useState(item.proposedGloss)
  const [notes, setNotes] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  async function decide(decision: 'approved' | 'rejected') {
    if (lock.current || !confirmed || !gloss.trim()) return
    lock.current = true; setBusy(true); setError('')
    try { await decideTranslationReview(item.id, decision, gloss.trim(), notes); if (mounted.current) onChanged() }
    catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : 'Chưa lưu được quyết định.') }
    finally { lock.current = false; if (mounted.current) setBusy(false) }
  }
  return <article className="plans-card"><h2>{item.sourceText}</h2><p>{item.votes} phiếu · {item.status === 'approved' ? 'Đã duyệt' : item.status === 'rejected' ? 'Đã từ chối' : 'Chờ duyệt'}</p>{item.reviewedGloss && <p>Bản đang dùng: {item.reviewedGloss}</p>}
    {item.ownProposal && <p>Cần một người duyệt khác xác nhận đề xuất của bạn.</p>}<label>Cú pháp ký hiệu<textarea maxLength={200} value={gloss} disabled={busy} onChange={e => { setGloss(e.target.value); setConfirmed(false) }} /></label><label>Ghi chú<textarea maxLength={2000} value={notes} disabled={busy} onChange={e => setNotes(e.target.value)} /></label>
    <label className="admin-check"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} />Tôi đã kiểm tra nghĩa, cú pháp và nội dung đề xuất.</label>
    <button className="plans-primary" disabled={busy || !confirmed || !gloss.trim() || item.ownProposal} onClick={() => void decide('approved')}>Duyệt và dùng cho câu này</button><button className="plans-secondary" disabled={busy || !confirmed} onClick={() => void decide('rejected')}>Từ chối / rút bản duyệt</button>{error && <p role="alert">{error}</p>}
  </article>
}
