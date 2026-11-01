import { AlertTriangle, ChevronLeft } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import { ExperimentalNotice } from '../components/ExperimentalNotice'
import { getAvailableTextToSignWords } from '../suggestions.service'
import { translateWithHistory, type TranslationEntry, proposeTranslation } from '../translation.api'
import {
  resolveTextToSign,
  TEXT_TO_SIGN_MAX_LENGTH,
  TextToSignUnavailableError,
  type TextToSignResult,
  type TextToSignTokenStatus,
} from '../text-to-sign.service'

import '../text-to-sign.css'
import '../translation-correction.css'

type RequestState =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'unavailable'
  | 'error'

const TOKEN_STATUS_LABELS: Record<TextToSignTokenStatus, string> = {
  resolved: 'Có ký hiệu và motion',
  unknown_token: 'Chưa xác định token',
  missing_sign: 'Chưa có ký hiệu',
  missing_motion: 'Chưa có chuyển động',
}

function readInitialText(value: unknown): string {
  if (
    typeof value === 'object' &&
    value !== null &&
    'text' in value &&
    typeof value.text === 'string'
  ) {
    return value.text
  }

  return ''
}

export function TextToSignInputPage() {
  const location = useLocation()

  return (
    <TextToSignContent
      key={location.key}
      initialText={readInitialText(location.state)}
    />
  )
}

function TextToSignContent({
  initialText,
}: {
  initialText: string
}) {
  const navigate = useNavigate()

  const [text, setText] = useState(initialText)
  const [state, setState] = useState<RequestState>('idle')
  const [message, setMessage] = useState('')
  const [result, setResult] = useState<TextToSignResult | null>(null)
  const [playerError, setPlayerError] = useState('')
  const [vslPreview, setVslPreview] = useState<string | null>(null)
  const [translationHistoryId, setTranslationHistoryId] = useState<string | null>(null)
  const [correctionDraft, setCorrectionDraft] = useState('')
  const [correctionSending, setCorrectionSending] = useState(false)
  const [correctionNotice, setCorrectionNotice] = useState('')
  const [translationMatch, setTranslationMatch] = useState<TranslationEntry['matchKind'] | null>(null)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [suggestionStatus, setSuggestionStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [suggestionSearch, setSuggestionSearch] = useState('')
  const [suggestionAttempt, setSuggestionAttempt] = useState(0)
  const visibleSuggestions = suggestions.filter((word) =>
    word.toLocaleLowerCase('vi-VN').includes(suggestionSearch.trim().toLocaleLowerCase('vi-VN')),
  )

  const controllerRef = useRef<AbortController | null>(null)

  const overLimit = text.length > TEXT_TO_SIGN_MAX_LENGTH
  const validInput = Boolean(text.trim()) && !overLimit

  useEffect(() => {
    return () => {
      const controller = controllerRef.current
      controllerRef.current = null
      controller?.abort()
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    getAvailableTextToSignWords(controller.signal)
      .then((words) => {
        if (controller.signal.aborted) return
        setSuggestions(words)
        setSuggestionStatus('ready')
      })
      .catch(() => {
        if (!controller.signal.aborted) setSuggestionStatus('error')
      })
    return () => controller.abort()
  }, [suggestionAttempt])

  function updateText(value: string) {
    const controller = controllerRef.current
    controllerRef.current = null
    controller?.abort()

    setText(value)
    setVslPreview(null)
    setTranslationHistoryId(null)
    setCorrectionDraft('')
    setCorrectionNotice('')
    setTranslationMatch(null)
    setState('idle')
    setMessage('')
    setPlayerError('')
    setResult(null)
  }

  async function convertText() {
    if (controllerRef.current) return

    const submittedText = text.trim()

    if (!submittedText) {
      setState('error')
      setMessage('Vui lòng nhập nội dung cần chuyển.')
      return
    }

    if (text.length > TEXT_TO_SIGN_MAX_LENGTH) {
      setState('error')
      setMessage(
        `Vui lòng nhập tối đa ${TEXT_TO_SIGN_MAX_LENGTH} ký tự.`,
      )
      return
    }

    const controller = new AbortController()
    controllerRef.current = controller

    setState('loading')
    setMessage('')
    setPlayerError('')
    setResult(null)
    setVslPreview(null)
    setTranslationHistoryId(null)
    setCorrectionNotice('')

    const timeout = window.setTimeout(() => {
      controller.abort()
    }, 30_000)

    try {
      // Pipeline: ordinary Vietnamese -> dataset VSL sample -> catalog/motion.
      // Unknown sentences never bypass this step to create extra signs.
      const translation = await translateWithHistory(submittedText, controller.signal)
      if (controllerRef.current === controller) {
        setTranslationHistoryId(translation.id)
        // Keep a correction typed after a failed attempt; never discard it on retry.
        setCorrectionDraft(current => current || translation.gloss || '')
      }
      if (controllerRef.current !== controller) return
      if (!translation.gloss) {
        setState('error')
        setMessage('Chưa có câu mẫu tương ứng trong bộ quy tắc. Hãy chọn một từ ở mục Từ/cụm từ có thể thử, hoặc nhập đúng câu đã được hỗ trợ. SignBridge không tự sắp xếp ký hiệu cho câu chưa có dữ liệu.')
        return
      }
      setVslPreview(translation.gloss)
      setTranslationMatch(translation.matchKind)
      const response = await resolveTextToSign(translation.gloss, controller.signal)

      if (controllerRef.current !== controller) return

      setResult(response)
      setState('ready')
    } catch (error) {
      if (controllerRef.current !== controller) return

      if (error instanceof TextToSignUnavailableError) {
        setState('unavailable')
        setMessage(
          'Chức năng chuyển văn bản thành ký hiệu hiện chưa sẵn sàng.',
        )
        return
      }

      setState('error')
      setMessage(
        controller.signal.aborted
          ? 'Xử lý quá lâu. Vui lòng thử lại.'
          : error instanceof Error && error.message.trim()
            ? error.message
            : 'Không chuyển được văn bản. Vui lòng thử lại.',
      )
    } finally {
      window.clearTimeout(timeout)

      if (controllerRef.current === controller) {
        controllerRef.current = null
      }
    }
  }

  async function sendUserCorrection() {
    if (!translationHistoryId || !correctionDraft.trim() || correctionSending) return
    setCorrectionSending(true)
    setCorrectionNotice('')
    try {
      await proposeTranslation(translationHistoryId, correctionDraft.trim())
      setCorrectionNotice('Đã gửi đề xuất. Chờ kiểm tra trước khi cập nhật quy tắc.')
    } catch (error) {
      setCorrectionNotice(error instanceof Error ? error.message : 'Chưa gửi được bản chỉnh sửa.')
    } finally {
      setCorrectionSending(false)
    }
  }

  async function copyUserCorrection() {
    if (!correctionDraft.trim()) return
    try {
      await navigator.clipboard.writeText(correctionDraft.trim())
      setCorrectionNotice('Đã sao chép bản chỉnh sửa. Đây chưa phải bản dịch được xác nhận.')
    } catch {
      setCorrectionNotice('Chưa sao chép tự động được. Hãy chọn và sao chép nội dung trong ô.')
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void convertText()
  }

  function openAvatar() {
    if (!result || result.sequence.length === 0) return

    setPlayerError('')

    try {
      navigate('/avatar-player', {
        state: { sequence: result },
      })
    } catch {
      setPlayerError(
        'Không mở được trình phát avatar. Vui lòng thử lại.',
      )
    }
  }

  const resolvedCount =
    result?.sequence.filter((item) => item.status === 'resolved')
      .length ?? 0

  return (
    <AppScreen activeNavigation="home">
      <div className="text-to-sign-page">
        <header className="text-to-sign-header">
          <button
            className="text-to-sign-back"
            type="button"
            aria-label="Quay lại trang chủ"
            onClick={() => navigate('/home')}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Văn bản → Ký hiệu</h1>
        </header>

        <ExperimentalNotice />

        <form
          className="text-to-sign-form"
          onSubmit={handleSubmit}
          noValidate
        >
          <label htmlFor="sign-text">
            Nhập nội dung tiếng Việt
          </label>

          <div className="text-area-shell">
            <textarea
              id="sign-text"
              value={text}
              maxLength={TEXT_TO_SIGN_MAX_LENGTH}
              placeholder="Nhập câu tiếng Việt"
              aria-describedby="sign-text-count"
              aria-invalid={overLimit}
              onChange={(event) => updateText(event.target.value)}
            />

            <span
              id="sign-text-count"
              className="character-count"
              style={overLimit ? { color: '#b91c1c' } : undefined}
            >
              {text.length} / {TEXT_TO_SIGN_MAX_LENGTH} ký tự
            </span>
          </div>

          {overLimit && (
            <p role="alert" style={{ color: '#b91c1c', fontSize: 12 }}>
              Nội dung đang vượt giới hạn ký tự.
            </p>
          )}

          <button
            type="button"
            disabled={text.length === 0 && state === 'idle'}
            onClick={() => updateText('')}
            style={{
              alignSelf: 'flex-end',
              marginTop: 8,
              padding: '6px 10px',
              border: '1px solid #d7e3e0',
              borderRadius: 8,
              background: '#ffffff',
              color: '#0c756b',
              cursor: 'pointer',
            }}
          >
            {state === 'loading' ? 'Hủy và xóa nội dung' : 'Xóa nội dung'}
          </button>

          <details className="quick-suggestions quick-suggestions--collapsible">
            <summary id="suggestion-title">Từ/cụm từ có thể thử ({suggestions.length})</summary>
            <p className="suggestion-explainer">
              Danh sách chỉ lấy từ Từ điển SignBridge và các ký hiệu đã có dữ liệu chuyển động cho avatar.
              Không lấy gợi ý từ nguồn ngoài. Kết quả vẫn đang thử nghiệm.
            </p>
            {suggestionStatus === 'loading' && <p className="suggestion-feedback" role="status">Đang tải từ có sẵn…</p>}
            {suggestionStatus === 'error' && <div>
              <p className="suggestion-feedback" role="alert">Chưa tải được danh sách từ SignBridge, không dùng gợi ý thay thế.</p>
              <button className="suggestion-retry" type="button" onClick={() => { setSuggestionStatus('loading'); setSuggestionAttempt(value => value + 1) }}>Tải lại gợi ý</button>
            </div>}
            {suggestionStatus === 'ready' && <>
              <label className="suggestion-search" htmlFor="sign-suggestion-search">
                Tìm trong danh sách từ có sẵn
                <input id="sign-suggestion-search" type="search" value={suggestionSearch}
                  placeholder="Tìm từ muốn xem" onChange={event => setSuggestionSearch(event.target.value)} />
              </label>
              <p className="suggestion-feedback" role="status">
                {visibleSuggestions.length} / {suggestions.length} từ/cụm từ đang hiển thị
              </p>
              {visibleSuggestions.length === 0
                ? <p className="suggestion-feedback">Chưa có từ phù hợp trong các ký hiệu đã có chuyển động.</p>
                : <div className="suggestion-list">
                    {visibleSuggestions.map((suggestion) => (
                      <button key={suggestion} type="button" onClick={() => updateText(suggestion)}>
                        {suggestion}
                      </button>
                    ))}
                  </div>}
            </>}
          </details>

          <button
            className="convert-button"
            type="submit"
            disabled={!validInput || state === 'loading'}
          >
            {state === 'loading'
              ? 'Đang chuyển…'
              : 'Chuyển thành ký hiệu'}
          </button>
        </form>

        {vslPreview && (
          <section className="vsl-preview" aria-labelledby="vsl-preview-title">
            <h2 id="vsl-preview-title">Bản cú pháp ký hiệu theo mẫu</h2>
            <p className="vsl-preview__source"><strong>Tiếng Việt:</strong> {text.trim()}</p>
            <p className="vsl-preview__output"><strong>Cú pháp dùng để tra ký hiệu:</strong> {vslPreview}</p>
            {translationMatch === 'draft-pattern' && (
              <p role="status" className="translation-warning">
                Cú pháp ghép thử nghiệm: đã lược bỏ từ nối nhưng giữ người đồng hành. Chưa được chuyên gia VSL thẩm định.
              </p>
            )}
            <p className="suggestion-feedback">Chuyển theo cặp câu trong bộ dữ liệu hoặc theo đúng một mục ký hiệu đã có motion. Chưa bảo đảm đúng ngữ pháp VSL ngoài bộ mẫu.</p>
          </section>
        )}

        {state === 'loading' && (
          <p role="status" style={{ fontSize: 13, marginTop: 16 }}>
            Đang xử lý văn bản…
          </p>
        )}

        {(state === 'unavailable' || state === 'error') && (
          <section className="sign-preview-card">
            <div className="sign-preview-card__title">
              <AlertTriangle size={16} />

              <h2>
                {state === 'unavailable'
                  ? 'Chưa sẵn sàng'
                  : 'Chưa xử lý được'}
              </h2>
            </div>

            <p role={state === 'error' ? 'alert' : 'status'}>
              {message}
            </p>

            <button
              className="convert-button"
              type="button"
              disabled={!validInput}
              onClick={() => void convertText()}
              style={{ marginTop: 12 }}
            >
              Thử lại
            </button>
          </section>
        )}

        {state === 'ready' && result && (
          <section
            aria-labelledby="sequence-result-title"
            style={{ marginTop: 18 }}
          >
            <h2
              id="sequence-result-title"
              style={{ fontSize: 16, margin: '0 0 10px' }}
            >
              Chuỗi ký hiệu
            </h2>

            {result.sequence.length === 0 ? (
              <p role="status">
                Chưa tạo được chuỗi ký hiệu cho nội dung này.
              </p>
            ) : (
              <>
                <p style={{ fontSize: 12, lineHeight: 1.6 }}>
                  Có {resolvedCount}/{result.sequence.length} thành
                  phần sẵn sàng.
                </p>

                <details className="sequence-details">
                  <summary>Hiện/ẩn chi tiết {result.sequence.length} thành phần</summary>
                <ol
                  style={{
                    display: 'grid',
                    gap: 10,
                    margin: 0,
                    paddingLeft: 22,
                  }}
                >
                  {result.sequence.map((item, index) => (
                    <li key={`${index}:${item.token}`}>
                      <div
                        style={{
                          padding: 12,
                          border: '1px solid #d7e3e0',
                          borderRadius: 10,
                          background: '#ffffff',
                        }}
                      >
                        <strong
                          style={{
                            display: 'block',
                            fontSize: 14,
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {item.token}
                        </strong>

                        <p
                          style={{
                            margin: '6px 0 0',
                            fontSize: 12,
                            color:
                              item.status === 'resolved'
                                ? '#0c756b'
                                : '#825c16',
                          }}
                        >
                          {TOKEN_STATUS_LABELS[item.status]}
                        </p>

                        {item.signName && (
                          <p
                            style={{
                              margin: '6px 0 0',
                              fontSize: 12,
                              overflowWrap: 'anywhere',
                            }}
                          >
                            Ký hiệu: {item.signName}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
                </details>

<p role="status" className="translation-warning">Nội dung có thể sai sót. Hãy kiểm tra kỹ trước khi sử dụng.</p>

                {resolvedCount !== result.sequence.length && (
                  <p role="status" className="suggestion-feedback">Một số ký hiệu chưa có chuyển động; không phát chuỗi thiếu thành phần để tránh hiểu sai.</p>
                )}

                <button
                  className="convert-button"
                  type="button"
                  onClick={openAvatar}
                  disabled={resolvedCount !== result.sequence.length}
                >
                  Mở trình phát avatar
                </button>

                {playerError && (
                  <p role="alert" style={{ color: '#b91c1c' }}>
                    {playerError}
                  </p>
                )}
              </>
            )}
          </section>
        )}
        {(state === 'error' || state === 'unavailable' || state === 'ready') && (
          <section className="translation-correction-editor" aria-labelledby="translation-correction-heading">
            <h2 id="translation-correction-heading">Đề xuất bản chỉnh sửa</h2>
            <p>Bạn có thể tự sửa cú pháp ký hiệu nếu bản chuyển đổi chưa đúng hoặc chưa xử lý được. Bản sửa là đề xuất, chưa được xác nhận và không tự động phát avatar.</p>
            <label htmlFor="translation-correction-draft">Cú pháp ký hiệu bạn đề xuất</label>
            <textarea
              id="translation-correction-draft"
              maxLength={200}
              value={correctionDraft}
              placeholder="Nhập bản chuyển đổi bạn cho là phù hợp…"
              onChange={(event) => { setCorrectionDraft(event.target.value); setCorrectionNotice('') }}
            />
            <div className="translation-correction-editor__actions">
              <button
                type="button"
                disabled={!correctionDraft.trim() || !translationHistoryId || correctionSending}
                onClick={() => void sendUserCorrection()}
              >
                {correctionSending ? 'Đang gửi…' : 'Gửi đề xuất chỉnh sửa'}
              </button>
              <button type="button" disabled={!correctionDraft.trim()} onClick={() => void copyUserCorrection()}>
                Sao chép
              </button>
            </div>
            {!translationHistoryId && (
              <p className="translation-correction-editor__hint" role="status">
                Backend hiện chưa ghi nhận được lượt dịch này nên chưa thể gửi đề xuất. Bạn vẫn có thể nhập và sao chép bản sửa. Khi API được cập nhật, hãy thử chuyển đổi lại để gửi.
              </p>
            )}
            {correctionNotice && <p className="translation-correction-editor__notice" role="status">{correctionNotice}</p>}
          </section>
        )}
      </div>
    </AppScreen>
  )
}
