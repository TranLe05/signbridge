import { useState } from 'react'
import {
  deleteAllTranslationData, deleteTranslation, listProposals, listTranslationHistory,
  proposeTranslation, voteTranslation, type TranslationEntry, type TranslationRanking,
} from './translation.api'

export function TranslationHistoryPanel({ reloadKey }: { reloadKey: number }) {
  const [shown, setShown] = useState(false)
  const [rows, setRows] = useState<TranslationEntry[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [proposal, setProposal] = useState('')
  const [ranking, setRanking] = useState<TranslationRanking | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  // reloadKey is read when the user expands/refreshes; no extra request on every edit.
  void reloadKey

  async function load(next = 1) {
    setPending(true); setError(''); setNotice('')
    try {
      const data = await listTranslationHistory(next)
      setRows(data.items); setPage(data.page); setTotal(data.total)
    } catch (e) { setError(e instanceof Error ? e.message : 'Không tải được lịch sử.') }
    finally { setPending(false) }
  }
  async function openSuggestions(row: TranslationEntry) {
    setSelected(row.id); setProposal(row.gloss ?? ''); setRanking(null); setError('')
    try { setRanking(await listProposals(row.id)) }
    catch (e) { setError(e instanceof Error ? e.message : 'Không tải được đề xuất.') }
  }
  async function save() {
    if (!selected || !proposal.trim()) return
    setPending(true); setError('')
    try {
      await proposeTranslation(selected, proposal.trim())
      setRanking(await listProposals(selected)); setNotice('Đã lưu đề xuất. Chưa được thẩm định chuyên môn.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Không gửi được đề xuất.') }
    finally { setPending(false) }
  }
  async function vote(id: string) {
    setPending(true); setError('')
    try { setRanking(await voteTranslation(id)); setNotice('Đã ghi nhận phiếu bình chọn của bạn.') }
    catch (e) { setError(e instanceof Error ? e.message : 'Không ghi được phiếu.') }
    finally { setPending(false) }
  }
  async function remove(id: string) {
    if (!window.confirm('Xóa lượt dịch này khỏi lịch sử tài khoản?')) return
    setPending(true)
    try { await deleteTranslation(id); if (selected === id) setSelected(null); await load(page) }
    catch (e) { setError(e instanceof Error ? e.message : 'Không xóa được lịch sử.') }
    finally { setPending(false) }
  }
  async function removeAll() {
    if (!window.confirm('Xóa toàn bộ lịch sử, phiếu bình chọn và đề xuất của bạn? Hành động không thể hoàn tác.')) return
    setPending(true)
    try { await deleteAllTranslationData(); setSelected(null); await load(1) }
    catch (e) { setError(e instanceof Error ? e.message : 'Không xóa được dữ liệu.') }
    finally { setPending(false) }
  }

  return (
    <details className="translation-history" onToggle={(e) => {
      if (e.currentTarget.open && !shown) { setShown(true); void load(1) }
      if (!e.currentTarget.open) setShown(false)
    }}>
      <summary>Lịch sử chuyển đổi của tôi</summary>
      <p className="translation-history__explain">SignBridge lưu mọi lượt chuyển đổi vào tài khoản để em xem lại và thống kê nhu cầu bổ sung ký hiệu. Bản sửa và phiếu bình chọn không tự trở thành quy tắc chính thức hoặc dữ liệu huấn luyện.</p>
      <div className="translation-history__actions">
        <button type="button" disabled={pending} onClick={() => void load(page)}>Tải lại lịch sử</button>
        <button type="button" disabled={pending || !rows.length} onClick={() => void removeAll()}>Xóa toàn bộ dữ liệu của tôi</button>
      </div>
      {error && <p role="alert" className="translation-history__error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {pending && <p role="status">Đang xử lý…</p>}
      {!pending && rows.length === 0 && <p>Chưa có lịch sử hoặc chưa tải được dữ liệu.</p>}
      <ul className="translation-history__list">
        {rows.map(row => (
          <li key={row.id}>
            <strong>{row.sourceText}</strong>
            <p>Chuỗi ký hiệu: {row.gloss ?? 'Chưa hỗ trợ chuyển đổi'}</p>
            {row.matchKind === 'draft-pattern' && <p role="status" className="translation-warning">Đề xuất ghép ký hiệu thử nghiệm, chưa thẩm định.</p>}
            <p>{row.complete ? 'Đủ motion' : `Chưa đầy đủ${row.missingTokens.length ? `: ${row.missingTokens.map(x => x.token).join(', ')}` : ''}`}</p>
            <div className="translation-history__actions">
              <button type="button" disabled={pending} onClick={() => void openSuggestions(row)}>Chỉnh sửa / bình chọn</button>
              <button type="button" disabled={pending} onClick={() => void remove(row.id)}>Xóa</button>
            </div>
          </li>
        ))}
      </ul>
      {total > 15 && <div className="translation-history__actions">
        <button disabled={pending || page <= 1} type="button" onClick={() => void load(page - 1)}>Trước</button>
        <span>Trang {page} / {Math.ceil(total / 15)}</span>
        <button disabled={pending || page * 15 >= total} type="button" onClick={() => void load(page + 1)}>Sau</button>
      </div>}
      {selected && <section className="translation-history__editor">
        <label htmlFor="translation-correction">Đề xuất cú pháp ký hiệu của em (cần được thẩm định)</label>
        <textarea id="translation-correction" maxLength={200} value={proposal} onChange={e => setProposal(e.target.value)} />
        <button type="button" disabled={pending || !proposal.trim()} onClick={() => void save()}>Gửi đề xuất</button>
        {ranking && <>
          <p>{ranking.ruleReferenceAvailable ? 'Có mẫu đối chiếu trong bộ quy tắc (chưa thay thế thẩm định chuyên môn). ' : ''}Các bản cộng đồng chỉ là đề xuất, chưa được xác minh.</p>
          {ranking.rankingStatus === 'needs_review' && <p>Các phương án đang hòa hoặc thiếu quy tắc để phân định, cần thẩm định.</p>}
          <ul>
            {ranking.proposals.map(item => <li key={item.id}>
              <span>{item.gloss} — {item.votes} phiếu ({Math.round(item.ratio * 100)}%)</span>{' '}
              <button type="button" disabled={pending} onClick={() => void vote(item.id)}>Bình chọn</button>
              {item.id === ranking.leaderProposalId && <span> · Đề xuất dẫn đầu (chưa thẩm định)</span>}
            </li>)}
          </ul>
        </>}
      </section>}
    </details>
  )
}
