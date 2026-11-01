import { useEffect, useRef, useState } from 'react'

import { TEXT_TO_SIGN_MAX_LENGTH } from '../text-to-sign.service'
import './experimental-notice.css'

const SESSION_KEY = 'signbridge.text-to-sign.notice.v1'
// Giữ thông báo đã xem khi trình duyệt không cho dùng sessionStorage.
let acknowledgedInMemory = false

function hasAcknowledged(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) === 'acknowledged' || acknowledgedInMemory
  } catch {
    return acknowledgedInMemory
  }
}

export function ExperimentalNotice() {
  const [open, setOpen] = useState(() => !hasAcknowledged())
  const dialogRef = useRef<HTMLDialogElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  function acknowledge() {
    acknowledgedInMemory = true
    try {
      window.sessionStorage.setItem(SESSION_KEY, 'acknowledged')
    } catch {
      // Chặn storage không được làm hỏng màn tra cứu.
    }
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    if (!dialog) return
    const previousFocus = document.activeElement
    dialog.showModal()
    confirmRef.current?.focus()
    return () => {
      dialog.close()
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    }
  }, [open])

  return (
    <>
      <aside className="experimental-banner" aria-label="Thông tin tính năng thử nghiệm">
        <strong>Đang thử nghiệm</strong>
        <p>Tra cứu ký hiệu theo nội dung nhập; kết quả chưa bảo đảm đúng câu hoặc ngữ pháp VSL.</p>
        <button type="button" onClick={() => setOpen(true)}>Xem lưu ý sử dụng</button>
      </aside>
      {open && (
        <dialog
          ref={dialogRef}
          className="experimental-dialog"
          aria-labelledby="experimental-title"
          aria-describedby="experimental-description"
          onCancel={event => { event.preventDefault(); acknowledge() }}
        >
          <h2 id="experimental-title">Tính năng đang thử nghiệm</h2>
          <div id="experimental-description">
            <p>Quy trình thử nghiệm gồm <strong>Tiếng Việt → cú pháp ký hiệu theo câu mẫu → ký hiệu có motion</strong>. Bộ dữ liệu chỉ chứa những cặp câu đã thu thập, chưa đủ để dịch tự động mọi câu hoặc bảo đảm ngữ pháp VSL.</p>
            <p>Mở mục <strong>"Từ/cụm từ có thể thử"</strong> để xem từ SignBridge có dữ liệu chuyển động. Với câu dài hơn, chỉ những câu có cặp mẫu phù hợp mới được chuyển cú pháp; câu chưa hỗ trợ sẽ báo rõ thay vì tạo ký hiệu thừa.</p><p>Nhấn mở phần chi tiết chuỗi ký hiệu khi cần. Hãy kiểm tra từng ký hiệu và ngữ cảnh; không dùng bản thử nghiệm làm căn cứ duy nhất trong y tế hoặc tình huống quan trọng.</p>
            <p>Không giới hạn số lượt tra cứu. Mỗi lần nhập tối đa {TEXT_TO_SIGN_MAX_LENGTH} ký tự.</p>
          </div>
          <button ref={confirmRef} className="experimental-confirm" type="button" onClick={acknowledge}>Tôi đã hiểu</button>
        </dialog>
      )}
    </>
  )
}
