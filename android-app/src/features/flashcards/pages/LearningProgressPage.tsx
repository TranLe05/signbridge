import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, RefreshCw } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import { AsyncState } from '../../../components/feedback/AsyncState'
import { AuthExpiredError } from '../../auth/auth.service'
import { fetchLearningProgress, type ApiLearningProgress } from '../learning.api'
import { formatReviewTime, PROGRESS_FETCH_LIMIT, PROGRESS_PAGE_SIZE, selectProgressItems, type ProgressFilter } from '../progress.view'
import { ProgressOverview } from '../components/ProgressOverview'
import '../learning-progress.css'

type Result = { kind: 'loading' } | { kind: 'ready'; data: ApiLearningProgress } | { kind: 'error'; message: string }
const filters: Array<{ value: ProgressFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'remembered', label: 'Đã nhớ' },
  { value: 'learning', label: 'Đang ôn' },
]

export function LearningProgressPage() {
  const [attempt, setAttempt] = useState(0)
  return <ProgressContent key={attempt} onReload={() => setAttempt(value => value + 1)} />
}

function ProgressContent({ onReload }: { onReload: () => void }) {
  const navigate = useNavigate()
  const [result, setResult] = useState<Result>({ kind: 'loading' })
  const [filter, setFilter] = useState<ProgressFilter>('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const listRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus()
    const controller = new AbortController()
    async function load() {
      try {
        const data = await fetchLearningProgress(PROGRESS_FETCH_LIMIT, controller.signal)
        if (!controller.signal.aborted) setResult({ kind: 'ready', data })
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof AuthExpiredError) {
          navigate('/login', { replace: true, state: { from: '/learning/progress' } })
          return
        }
        setResult({ kind: 'error', message: error instanceof Error ? error.message : 'Không tải được tiến độ. Vui lòng thử lại.' })
      }
    }
    void load()
    return () => controller.abort()
  }, [navigate])

  const data = result.kind === 'ready' ? result.data : null
  const items = selectProgressItems(data?.items ?? [], filter, query)
  const totalPages = Math.max(1, Math.ceil(items.length / PROGRESS_PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const visibleItems = items.slice((currentPage - 1) * PROGRESS_PAGE_SIZE, currentPage * PROGRESS_PAGE_SIZE)

  function changePage(next: number) {
    setPage(next)
    listRef.current?.focus()
  }

  return (
    <AppScreen activeNavigation="flashcards">
      <div className="learning-progress-page">
        <header className="learning-progress-header">
          <Link to="/flashcards" className="learning-progress-back" aria-label="Về Ôn tập ký hiệu"><ChevronLeft size={22} aria-hidden="true" /></Link>
          <h1 ref={headingRef} tabIndex={-1}>Tiến độ học tập</h1>
          <button className="learning-progress-refresh" type="button" onClick={onReload} disabled={result.kind === 'loading'} aria-label="Tải lại tiến độ" title="Tải lại tiến độ"><RefreshCw size={20} aria-hidden="true" /></button>
        </header>

        {result.kind === 'loading' && <AsyncState kind="loading" title="Đang tải tiến độ…" />}
        {result.kind === 'error' && <AsyncState kind="error" title="Không tải được tiến độ" description={result.message} action={{ label: 'Thử lại', onClick: onReload }} />}

        {data && <>
          {data.summary.studiedSigns === 0 ? <AsyncState kind="empty" title="Bạn chưa ôn tập ký hiệu nào" description="Bắt đầu một lượt ôn tập để lưu kết quả học của bạn." action={{ label: 'Bắt đầu ôn tập', onClick: () => navigate('/flashcards') }} /> : <>
            <ProgressOverview summary={data.summary} />
            <Link className="learning-progress-practice" to="/flashcards">Tiếp tục ôn tập</Link>
            <details className="learning-progress-details" onToggle={event => setDetailsOpen(event.currentTarget.open)}>
              <summary>Xem từng ký hiệu</summary>
              {detailsOpen && <section className="learning-progress-list" aria-labelledby="reviewed-signs-title">
              <h2 id="reviewed-signs-title" ref={listRef} tabIndex={-1}>Ký hiệu đã ôn</h2>
              {data.items.length < data.summary.studiedSigns && <p className="learning-progress-note">Danh sách có {data.items.length.toLocaleString('vi-VN')} trên {data.summary.studiedSigns.toLocaleString('vi-VN')} ký hiệu đã ôn. Tổng kết phía trên tính toàn bộ kết quả đã lưu.</p>}
              <label className="learning-progress-search">Tìm ký hiệu đã ôn
                <input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(1) }} placeholder="Nhập tên ký hiệu" />
              </label>
              <div className="learning-progress-filters" role="group" aria-label="Lọc trạng thái ghi nhớ">
                {filters.map(option => <button key={option.value} type="button" aria-pressed={filter === option.value} onClick={() => { setFilter(option.value); setPage(1) }}>{option.label}</button>)}
              </div>
              <p role="status" className="learning-progress-note">{items.length.toLocaleString('vi-VN')} ký hiệu trong danh sách hiện tại</p>
              {items.length === 0 ? <p>Không có ký hiệu phù hợp. Thử đổi tên tìm kiếm hoặc bộ lọc.</p> : <>
                <ul className="learning-progress-items">
                  {visibleItems.map(item => <li key={item.signId}>
                    <div className="learning-progress-item-heading"><h3>{item.word.trim() || 'Ký hiệu chưa có tên'}</h3><span>{item.remembered ? 'Đã nhớ' : 'Đang ôn'}</span></div>
                    <p>Đúng {item.correctCount.toLocaleString('vi-VN')} · Sai {item.incorrectCount.toLocaleString('vi-VN')}</p>
                    <p>Đánh giá gần nhất: {item.lastReviewedAt ? <time dateTime={item.lastReviewedAt}>{formatReviewTime(item.lastReviewedAt)}</time> : 'Chưa có thời gian đánh giá'}</p>
                  </li>)}
                </ul>
                {totalPages > 1 && <nav className="learning-progress-pagination" aria-label="Phân trang ký hiệu đã ôn">
                  <button type="button" disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)}>Trước</button>
                  <span role="status">Trang {currentPage} / {totalPages}</span>
                  <button type="button" disabled={currentPage === totalPages} onClick={() => changePage(currentPage + 1)}>Sau</button>
                </nav>}
              </>}
            </section>}
            </details>
          </>}
        </>}
      </div>
    </AppScreen>
  )
}
