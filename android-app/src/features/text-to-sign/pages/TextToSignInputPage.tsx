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
import {
  resolveTextToSign,
  TEXT_TO_SIGN_MAX_LENGTH,
  TextToSignUnavailableError,
  type TextToSignResult,
  type TextToSignTokenStatus,
} from '../text-to-sign.service'

import '../text-to-sign.css'

type RequestState =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'unavailable'
  | 'error'

const SUGGESTIONS = [
  'Xin chào',
  'Cảm ơn',
  'Tôi cần giúp đỡ',
]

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

  function updateText(value: string) {
    const controller = controllerRef.current
    controllerRef.current = null
    controller?.abort()

    setText(value)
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

    const timeout = window.setTimeout(() => {
      controller.abort()
    }, 30_000)

    try {
      const response = await resolveTextToSign(
        submittedText,
        controller.signal,
      )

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
          : 'Không chuyển được văn bản. Vui lòng thử lại.',
      )
    } finally {
      window.clearTimeout(timeout)

      if (controllerRef.current === controller) {
        controllerRef.current = null
      }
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

          <section
            className="quick-suggestions"
            aria-labelledby="suggestion-title"
          >
            <h2 id="suggestion-title">Gợi ý nhập nhanh</h2>

            <div className="suggestion-list">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => updateText(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </section>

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

                <button
                  className="convert-button"
                  type="button"
                  onClick={openAvatar}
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
      </div>
    </AppScreen>
  )
}
