import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AsyncState } from '../../../components/feedback/AsyncState'
import { AuthExpiredError } from '../../auth/auth.service'
import { fetchDataSummary, type DataSummary } from '../data-summary.api'
import '../data-summary.css'

type Result = { kind: 'loading' } | { kind: 'ready'; data: DataSummary } | { kind: 'error'; message: string }

export function DataSummaryPanel() {
  const [attempt, setAttempt] = useState(0)
  return <SummaryContent key={attempt} onReload={() => setAttempt(value => value + 1)} />
}

function SummaryContent({ onReload }: { onReload: () => void }) {
  const navigate = useNavigate()
  const [result, setResult] = useState<Result>({ kind: 'loading' })

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const data = await fetchDataSummary(controller.signal)
        if (!controller.signal.aborted) setResult({ kind: 'ready', data })
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof AuthExpiredError) {
          navigate('/login', { replace: true, state: { from: '/settings/privacy' } })
          return
        }
        setResult({ kind: 'error', message: error instanceof Error ? error.message : 'Không tải được thống kê. Vui lòng thử lại.' })
      }
    }
    void load()
    return () => controller.abort()
  }, [navigate])

  if (result.kind === 'loading') return <AsyncState kind="loading" title="Đang tải thống kê…" />
  if (result.kind === 'error') return <AsyncState kind="error" title="Không tải được thống kê" description={result.message} action={{ label: 'Thử lại', onClick: onReload }} />

  const rows = [
    { label: 'Đóng góp đã gửi', value: result.data.uploaded },
    { label: 'Được duyệt', value: result.data.qaAccepted },
    { label: 'Đủ điều kiện huấn luyện', value: result.data.trainingEligible },
    { label: 'Đủ điều kiện thương mại', value: result.data.commercialUseEligible },
  ]
  return (
    <div className="data-summary-panel">
      {result.data.uploaded === 0 && <p role="status">Bạn chưa có đóng góp đã gửi được ghi nhận.</p>}
      <dl className="data-summary-list" aria-label="Thống kê đóng góp cá nhân">
        {rows.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.value.toLocaleString('vi-VN')}</dd></div>)}
      </dl>
      <p>Đủ điều kiện không có nghĩa dữ liệu đã được sử dụng để huấn luyện hoặc thương mại.</p>
      <div className="data-summary-actions">
        <button type="button" onClick={onReload}>Tải lại thống kê</button>
        <Link className="settings-detail__link" to="/contribute/history">Xem lịch sử đóng góp</Link>
      </div>
    </div>
  )
}
