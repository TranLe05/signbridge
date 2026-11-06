import { useEffect, useState } from 'react'
import { apiRequest } from '../../../lib/api-client'
export function OrganizationContact() {
  const [contact, setContact] = useState('')
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void apiRequest<{ contact: string }>('/policies/contribution', { signal: controller.signal, authenticated: false }).then(row => {
      if (typeof row.contact !== 'string' || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(row.contact.trim())) throw new Error('Contact unavailable')
      if (!controller.signal.aborted) setContact(row.contact.trim())
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [attempt])
  return <section className="plans-card"><h2>Trao đổi hợp đồng</h2><p>Gói này được đăng ký qua hợp đồng với SignBridge. Gửi nhu cầu đào tạo, số học viên và thông tin liên hệ. SignBridge sẽ xác nhận phạm vi, thời hạn và chi phí trước khi kích hoạt.</p>{contact ? <a className="plans-primary" href={`mailto:${contact}?subject=${encodeURIComponent('Tư vấn gói doanh nghiệp SignBridge')}`}>Liên hệ SignBridge</a> : failed ? <><p role="status">Chưa tải được địa chỉ liên hệ.</p><button className="plans-secondary" onClick={() => { setFailed(false); setAttempt(x => x + 1) }}>Thử lại</button></> : <p role="status">Đang tải thông tin liên hệ…</p>}</section>
}
