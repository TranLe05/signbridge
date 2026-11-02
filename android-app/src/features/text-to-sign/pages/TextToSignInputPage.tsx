import { ChevronLeft, Copy } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppScreen } from '../../../components/layout/AppScreen'
import { ExperimentalNotice } from '../components/ExperimentalNotice'
import { applyVslRules } from '../vsl-rules'
import { emptyTextFlow, useTextFlow } from '../flow-context'
import { getAvailableTextToSignWords } from '../suggestions.service'
import { proposeTranslation, translateWithHistory } from '../translation.api'
import { TEXT_TO_SIGN_MAX_LENGTH } from '../text-to-sign.service'
import '../text-to-sign.css'
import '../translation-correction.css'
import '../composition.css'

type State = 'idle' | 'loading' | 'error'
export function TextToSignInputPage() {
  const navigate = useNavigate()
  const { draft, setDraft } = useTextFlow()
  const [state, setState] = useState<State>('idle')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [sending, setSending] = useState(false)
  const sendLock = useRef(false)
  const controllerRef = useRef<AbortController | null>(null)
  const mountedRef = useRef(false)
  const revisionRef = useRef(0)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [suggestionState, setSuggestionState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [suggestionAttempt, setSuggestionAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [visibleCount, setVisibleCount] = useState(20)
  const filtered = suggestions.filter(word => word.toLocaleLowerCase('vi-VN').includes(query.trim().toLocaleLowerCase('vi-VN')))
  const busy = state === 'loading'
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false; controllerRef.current?.abort() }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    void getAvailableTextToSignWords(controller.signal).then(words => {
      if (!controller.signal.aborted) { setSuggestions(words); setSuggestionState('ready') }
    }).catch(() => { if (!controller.signal.aborted) setSuggestionState('error') })
    return () => controller.abort()
  }, [suggestionAttempt])
  function updateText(text: string) {
    revisionRef.current++
    controllerRef.current?.abort(); controllerRef.current = null
    setDraft({ ...emptyTextFlow(), text }); setState('idle'); setError(''); setNotice('')
  }
  async function convert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (controllerRef.current || !draft.text.trim() || draft.text.length > TEXT_TO_SIGN_MAX_LENGTH) return
    const controller = new AbortController()
    controllerRef.current = controller
    setState('loading'); setError(''); setNotice('')
    const timeout = window.setTimeout(() => controller.abort(), 30_000)
    try {
      const entry = await translateWithHistory(draft.text.trim(), controller.signal)
      if (controllerRef.current !== controller || controller.signal.aborted) return
      // QT1–QT5 owner-supplied table takes priority over older sample mappings.
      const local = applyVslRules(draft.text.trim())
      setDraft(current => ({ ...current, translation: entry, gloss: local?.gloss ?? entry.gloss?.trim() ?? '', converted: !!(local?.gloss || entry.gloss?.trim()), edited: false }))
      setState('idle')
    } catch (failure) {
      if (controllerRef.current !== controller) return
      setState('error')
      setError(controller.signal.aborted ? 'Xử lý quá lâu. Vui lòng thử lại.' : failure instanceof Error ? failure.message : 'Chưa chuyển được văn bản.')
    } finally {
      window.clearTimeout(timeout)
      if (controllerRef.current === controller) controllerRef.current = null
    }
  }
  async function sendCorrection() {
    if (!draft.translation?.id || !draft.gloss.trim() || draft.gloss.length > TEXT_TO_SIGN_MAX_LENGTH || sendLock.current) return
    const revision = revisionRef.current
    sendLock.current = true; setSending(true); setNotice('')
    try {
      await proposeTranslation(draft.translation.id, draft.gloss.trim())
      if (mountedRef.current && revisionRef.current === revision) setNotice('Đã gửi đề xuất, chờ duyệt.')
    } catch (failure) {
      if (mountedRef.current && revisionRef.current === revision) setNotice(failure instanceof Error ? failure.message : 'Chưa gửi được đề xuất.')
    } finally {
      sendLock.current = false
      if (mountedRef.current) setSending(false)
    }
  }
  async function copyDraft() {
    const revision = revisionRef.current
    try { await navigator.clipboard.writeText(draft.gloss); if (mountedRef.current && revisionRef.current === revision) setNotice('Đã sao chép.') }
    catch { if (mountedRef.current && revisionRef.current === revision) setNotice('Hãy chọn nội dung trong ô để sao chép.') }
  }
  return <AppScreen activeNavigation="home">
    <div className="text-to-sign-page composition-page text-flow-editor">
      <header className="text-to-sign-header">
        <button className="text-to-sign-back" type="button" aria-label="Quay lại trang chủ" onClick={() => navigate('/home')}><ChevronLeft size={22} /></button>
        <h1>Chuyển văn bản</h1>
      </header>
      <form className="text-to-sign-form" onSubmit={event => void convert(event)} noValidate>
        <label htmlFor="sign-text">Tiếng Việt thông thường</label>
        <div className="text-area-shell">
          <textarea id="sign-text" value={draft.text} maxLength={TEXT_TO_SIGN_MAX_LENGTH} placeholder="Nhập nội dung muốn chuyển"
            aria-describedby="sign-text-count" onChange={event => updateText(event.target.value)} />
          <span id="sign-text-count" className="character-count">{draft.text.length}/{TEXT_TO_SIGN_MAX_LENGTH}</span>
        </div>
        <div className="composition-input-actions"><button type="button" className="composition-link" disabled={!draft.text} onClick={() => updateText('')}>Xóa nội dung</button></div>
        <button className="convert-button" type="submit" disabled={!draft.text.trim() || draft.text.length > TEXT_TO_SIGN_MAX_LENGTH || busy}>{busy ? 'Đang chuyển…' : 'Chuyển văn bản'}</button>
      </form>
      {error && <p role="alert" className="composition-error">{error}</p>}
      {draft.translation && <section className="translation-correction-editor composition-editor" aria-labelledby="composition-edit-heading">
        <h2 id="composition-edit-heading">Văn bản theo cú pháp ký hiệu</h2>
        {!draft.converted && <p role="status" className="composition-note">Chưa có quy tắc phù hợp cho câu này. Bạn có thể nhập bản đề xuất hoặc xem các từ có sẵn.</p>}
        <label className="composition-sr-only" htmlFor="translation-correction-draft">Bản chuyển đổi và đề xuất chỉnh sửa</label>
        <textarea id="translation-correction-draft" value={draft.gloss} maxLength={TEXT_TO_SIGN_MAX_LENGTH} rows={3}
          placeholder="Nhập bản chuyển đổi bạn đề xuất" onChange={event => { revisionRef.current++; setDraft(current => ({ ...current, gloss: event.target.value, edited: true })); setNotice('') }} />
        {draft.edited && <p className="composition-note">Bản bạn chỉnh sửa, chưa được duyệt.</p>}
        <div className="composition-actions">
          <button type="button" className="composition-primary" disabled={!draft.gloss.trim() || draft.gloss.length > TEXT_TO_SIGN_MAX_LENGTH || busy} onClick={() => navigate('result')}>Chuyển sang ký hiệu</button>
          <button type="button" className="composition-copy" aria-label="Sao chép văn bản chuyển đổi" title="Sao chép" disabled={!draft.gloss.trim()} onClick={() => void copyDraft()}><Copy size={17} /></button>
        </div>
        <div className="composition-row">
          <button type="button" className="composition-link" disabled={!draft.edited || !draft.gloss.trim() || sending || busy} onClick={() => void sendCorrection()}>{sending ? 'Đang gửi…' : 'Gửi đề xuất chỉnh sửa'}</button>
          {!draft.converted && !draft.gloss.trim() && <button type="button" className="composition-link" onClick={() => navigate('result')}>Xem các từ có sẵn</button>}
        </div>
        {notice && <p role="status" className="composition-note">{notice}</p>}
      </section>}
      <details className="quick-suggestions quick-suggestions--collapsible composition-dictionary">
        <summary>Từ điển{suggestionState === 'ready' ? ` (${suggestions.length})` : ''}</summary>
        {suggestionState === 'loading' && <p role="status" className="composition-note">Đang tải từ điển…</p>}
        {suggestionState === 'error' && <p role="alert">Chưa tải được từ điển. <button type="button" className="composition-link" onClick={() => { setSuggestionState('loading'); setSuggestionAttempt(x => x + 1) }}>Tải lại</button></p>}
        {suggestionState === 'ready' && <>
          <label className="suggestion-search" htmlFor="sign-suggestion-search">Tìm từ<input id="sign-suggestion-search" type="search" value={query} placeholder="Tìm trong toàn bộ từ điển" onChange={event => { setQuery(event.target.value); setVisibleCount(20) }} /></label>
          <p className="composition-note">Chọn từ để thêm vào nội dung.</p>
          <div className="suggestion-list">{filtered.slice(0, visibleCount).map(word => {
            const combined = draft.text.trim() ? `${draft.text.trim()} ${word}` : word
            return <button key={word} type="button" title="Thêm vào nội dung" disabled={combined.length > TEXT_TO_SIGN_MAX_LENGTH} onClick={() => updateText(combined)}>{word}</button>
          })}</div>
          {!filtered.length && <p className="composition-note">Không tìm thấy từ phù hợp.</p>}
          {filtered.length > visibleCount && <button type="button" className="composition-link" onClick={() => setVisibleCount(x => x + 20)}>Xem thêm ({filtered.length - visibleCount})</button>}
        </>}
      </details>
      <ExperimentalNotice />
    </div>
  </AppScreen>
}
