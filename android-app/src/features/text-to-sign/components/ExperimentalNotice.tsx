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
        <strong>Thử nghiệm</strong>
        <button type="button" onClick={() => setOpen(true)}>Lưu ý sử dụng</button>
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
            <p>Mục <strong>Từ điển</strong> lấy toàn bộ từ đã có trong SignBridge. Khi câu chưa có mẫu, ứng dụng ghép các từ/cụm từ theo thứ tự nhập, ưu tiên cụm dài đã có. Avatar hoặc video được lấy từ cùng mục Dictionary; phần thiếu sẽ được báo rõ.</p>
            <p>Ghép từ và bản chỉnh sửa chưa phải bản dịch ngữ pháp VSL đã được xác nhận. Hãy kiểm tra ngữ cảnh trước khi sử dụng.</p>
            <p>Không giới hạn số lượt tra cứu. Mỗi lần nhập tối đa {TEXT_TO_SIGN_MAX_LENGTH} ký tự.</p>
          </div>
          <button ref={confirmRef} className="experimental-confirm" type="button" onClick={acknowledge}>Tôi đã hiểu</button>
        </dialog>
      )}
    </>
  )
}
