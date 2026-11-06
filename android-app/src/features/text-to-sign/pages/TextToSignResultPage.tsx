import { ChevronLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppScreen } from '../../../components/layout/AppScreen'
import { useTextFlow, type PreparedTextSequence } from '../flow-context'
import { SignSequencePreview } from '../SignSequencePreview'
import '../text-to-sign.css'
import '../composition.css'

export function TextToSignResultPage() {
  const { active } = useTextFlow()
  // Keep the shared text draft, but dispose media immediately if auth validation fails.
  return active ? <ResultContent /> : null
}
function ResultContent() {
  const navigate = useNavigate()
  const { draft, prepareSequence } = useTextFlow()
  const [prepared, setPrepared] = useState<PreparedTextSequence | null>(null)
  const result = prepared?.result
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const text = draft.gloss.trim() || draft.text.trim()
  useEffect(() => {
    if (!text) return
    let active = true
    void prepareSequence(text, attempt > 0).then(value => {
      if (active) setPrepared(value)
    }).catch(failure => {
      if (active) setError(failure instanceof Error ? failure.message : 'Chưa tải được ký hiệu.')
    })
    return () => { active = false }
  }, [text, attempt, prepareSequence])
  function back() { navigate('/text-to-sign') }
  return <AppScreen activeNavigation="home"><div className="text-to-sign-page composition-page text-flow-result">
    <header className="text-to-sign-header">
      <button type="button" className="text-to-sign-back" aria-label="Quay lại sửa văn bản" onClick={back}><ChevronLeft size={22} /></button>
      <h1>Xem ký hiệu</h1>
    </header>
    {!text ? <div><p>Hãy nhập văn bản trước khi xem ký hiệu.</p><button className="composition-link" type="button" onClick={back}>Nhập văn bản</button></div> : <>
      <p className="composition-output">{text}</p>
      {!draft.gloss.trim() && <p className="composition-note">Ghép các từ có sẵn theo câu gốc; chưa chuyển cú pháp ký hiệu.</p>}
      {draft.edited && draft.gloss.trim() && <p className="composition-note">Đang xem bản bạn chỉnh sửa, chưa được duyệt.</p>}
      {error ? <p role="alert" className="composition-error">{error} <button type="button" className="composition-link" onClick={() => { setError(''); setPrepared(null); setAttempt(x => x + 1) }}>Thử lại</button></p> : !result ? <p role="status">Đang tra ký hiệu…</p> : <>
        <ol className="composition-tokens" aria-label="Các thành phần theo thứ tự">{result.sequence.map((token, index) => <li key={`${index}:${token.token}`} className={token.signId ? '' : 'is-missing'}>{token.token}{!token.signId && <span className="composition-sr-only">: chưa có ký hiệu</span>}</li>)}</ol>
        <SignSequencePreview result={result} preparedSteps={prepared?.steps} />
      </>}
      <button type="button" className="composition-link" onClick={back}>Sửa văn bản</button>
    </>}
  </div></AppScreen>
}
