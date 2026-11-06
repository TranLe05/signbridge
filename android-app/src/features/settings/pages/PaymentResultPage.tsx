import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AppScreen } from '../../../components/layout/AppScreen'
import { getPaymentStatus, type PaymentStatus } from '../subscriptions.api'

export function PaymentResultPage() {
  const [params] = useSearchParams()
  const orderId = params.get('vnp_TxnRef') || ''
  const [status, setStatus] = useState<PaymentStatus | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!orderId) return
    const controller = new AbortController()
    // Read the signed-in user's order from BE. A success query parameter is
    // never sufficient to grant entitlement or show a successful purchase.
    void getPaymentStatus(orderId, controller.signal).then(row => {
      if (!controller.signal.aborted) setStatus(row)
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa kiểm tra được giao dịch.') })
    return () => controller.abort()
  }, [orderId, attempt])
  return <AppScreen activeNavigation="profile"><div className="plans-page"><h1>Kết quả thanh toán</h1>
    {!orderId ? <p role="alert">Thiếu mã đơn hàng.</p> : error ? <p role="alert">{error}</p> :
      <p role="status">{status?.status === 'success' ? 'Máy chủ đã xác nhận thanh toán thành công.' : status?.status === 'failed' ? 'Thanh toán không thành công.' : 'Đang chờ xác nhận từ máy chủ thanh toán.'}</p>}
    {!!orderId && status?.status !== 'success' && <button className="catalog-button" onClick={() => { setError(''); setAttempt(x => x + 1) }}>Kiểm tra lại giao dịch</button>}
    {status?.status === 'success' && status.paidProUntil && <p>Quyền trả phí đến {new Date(status.paidProUntil).toLocaleString('vi-VN')}.</p>}
    <Link to="/plans">Xem gói và quyền sử dụng</Link>
  </div></AppScreen>
}
