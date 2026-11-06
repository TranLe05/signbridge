import { Check, ChevronLeft, Clock3, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import { AuthExpiredError } from '../../auth/auth.service'
import { FeedbackHttpError } from '../recognition.feedback.api'
import {
  getAccessibilityFontSize,
  loadAccessibilityPreferences,
} from '../../settings/accessibility.preferences'
import {
  parseRecognitionSnapshot,
  type RecognitionResult,
  type RecognitionRuntimeState,
  type RecognitionSnapshot,
} from '../recognition.adapter'
import {
  getRecognitionFeedbackAdapter,
  makeRecognitionFeedbackSubmission,
  submitRecognitionFeedback,
  type RecognitionFeedbackReceipt,
  type RecognitionFeedbackSubmission,
} from '../recognition.feedback'

import { convertRecognitionText } from '../../text-to-sign/translation.api'

import '../recognition.css'

type TextMode = 'gloss' | 'standard' | 'vsl' | 'simplified'
type FeedbackChoice = 'correct' | 'incorrect' | null
type FeedbackPhase = 'idle' | 'sending' | 'failed' | 'blocked' | 'expired'

const TEXT_MODE_LABELS: Record<TextMode, string> = {
  gloss: 'Chuỗi ký hiệu gốc',
  standard: 'Tiếng Việt chuẩn',
  simplified: 'Tiếng Việt dễ hiểu',
  vsl: 'Cú pháp ký hiệu (VSL)',
}

const STATE_LABELS: Record<RecognitionRuntimeState, string> = {
  idle: 'Chưa có kết quả',
  no_hand: 'Chưa phát hiện bàn tay',
  processing: 'Đang xử lý',
  low_confidence: 'Chưa đủ độ tin cậy',
  unknown: 'Chưa xác định được ký hiệu',
  recognized: 'Đã nhận diện',
  model_error: 'Nhận diện gặp lỗi',
}

const STATE_DESCRIPTIONS: Record<RecognitionRuntimeState, string> = {
  idle: 'Hãy quay lại camera và bắt đầu nhận diện.',
  no_hand:
    'Đặt bàn tay và phần thân trên trong khung hình rồi thử lại.',
  processing:
    'Snapshot này chưa có kết quả cuối cùng. Hãy quay lại camera.',
  low_confidence:
    'Mô hình chưa đủ tin cậy để xác nhận ký hiệu. ' +
    'Bạn có thể điều chỉnh ánh sáng và thử lại.',
  unknown:
    'Mô hình chưa xác định được ký hiệu. ' +
    'Hãy thực hiện lại ký hiệu rõ ràng trong khung hình.',
  recognized:
    'Kết quả có thể chưa chính xác. Hãy kiểm tra trước khi sử dụng.',
  model_error:
    'Chưa có kết quả hợp lệ. Hãy quay lại camera và thử lại.',
}

function readSnapshot(value: unknown): RecognitionSnapshot | null {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('snapshot' in value)
  ) {
    return null
  }

  try {
    return parseRecognitionSnapshot(value.snapshot)
  } catch {
    return null
  }
}

function formatConfidence(value: number): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(value)
}

function RawTokens({
  tokens,
  fontSize,
}: {
  tokens: readonly string[]
  fontSize: number
}) {
  if (tokens.length === 0) {
    return (
      <p className="feedback-message" style={{ fontSize, lineHeight: 1.7 }}>
        Chưa có token gốc để hiển thị.
      </p>
    )
  }

  return (
    <ol
      aria-label="Token gốc theo thứ tự nhận diện"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        margin: '10px 0 0',
        padding: 0,
        listStyle: 'none',
      }}
    >
      {tokens.map((token, index) => (
        <li
          key={`${index}:${token}`}
          style={{
            maxWidth: '100%',
            padding: '7px 10px',
            borderRadius: 8,
            background: '#edf3f1',
            color: '#102321',
            fontSize,
            lineHeight: 1.7,
            overflowWrap: 'anywhere',
          }}
        >
          {token}
        </li>
      ))}
    </ol>
  )
}

function RecognitionTextOutput({
  result,
  fontSize,
}: {
  result: RecognitionResult
  fontSize: number
}) {
  const [mode, setMode] = useState<TextMode>('standard')
  const [datasetStandard, setDatasetStandard] = useState<string | null>(null)
  const [lookupFinished, setLookupFinished] = useState(false)
  const [textVsl, setTextVsl] = useState<string | null>(null)
  const [conversionError, setConversionError] = useState('')

  const rawText = result.rawTokens.length > 0
    ? result.rawTokens.join(' ')
    : result.signName ?? ''

  useEffect(() => {
    if (!rawText) return
    const controller = new AbortController()
    const standard = result.textStandard || (result.rawTokens.length <= 1 ? result.signName : null)
    void convertRecognitionText(standard || rawText, standard ? 'standard' : 'gloss', controller.signal)
      .then(value => {
        if (controller.signal.aborted) return
        setDatasetStandard(value.textStandard)
        setTextVsl(value.textVsl)
        setLookupFinished(true)
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setLookupFinished(true)
          setConversionError(error instanceof Error ? error.message : 'Chưa chuyển được văn bản.')
        }
      })
    return () => controller.abort()
  }, [rawText, result.textStandard, result.rawTokens.length, result.signName])

  const singleLabel = result.rawTokens.length <= 1 ? result.signName : null
  const texts: Record<TextMode, string | null> = {
    gloss: rawText || null,
    standard: result.textStandard || datasetStandard || singleLabel,
    simplified: result.textSimplified,
    vsl: textVsl,
  }
  const options: Array<{ value: TextMode; label: string }> = [
    { value: 'gloss', label: 'Ký hiệu gốc' },
    { value: 'standard', label: 'Tiếng Việt chuẩn' },
    { value: 'vsl', label: 'Cú pháp ký hiệu (VSL)' },
    { value: 'simplified', label: 'Tiếng Việt dễ hiểu' },
  ]
  const selected = texts[mode]

  return (
    <section className="result-feedback" aria-labelledby="recognition-text-title">
      <h3 id="recognition-text-title">Chọn loại văn bản</h3>
      <p className="feedback-message" style={{ fontSize, lineHeight: 1.7 }}>
        Chuyển giữa tiếng Việt thông thường và cú pháp ký hiệu (VSL).
        Nhận diện hiện hỗ trợ từng ký hiệu; câu ngoài quy tắc có thể chưa chuyển được.
      </p>
      <div role="group" aria-label="Chọn loại văn bản" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {options.map(option => (
          <button key={option.value} className="result-retry-button" type="button"
            aria-pressed={mode === option.value} onClick={() => setMode(option.value)}
            style={{ marginTop: 0, minHeight: 44, width: 'auto', flex: '1 1 130px',
              background: mode === option.value ? '#0c756b' : '#ffffff',
              color: mode === option.value ? '#ffffff' : '#0c756b' }}>
            {option.label}
          </button>
        ))}
      </div>
      <div style={{ marginTop: 12, padding: 14, border: '1px solid #d7e3e0', borderRadius: 12, background: '#ffffff' }}>
        <span style={{ color: '#657a77', fontSize }}>{TEXT_MODE_LABELS[mode]}</span>
        {selected ? (
          <p style={{ margin: '8px 0 0', color: '#102321', fontSize, lineHeight: 1.7,
            whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{selected}</p>
        ) : (
          <p role="status" style={{ fontSize, lineHeight: 1.7, margin: '8px 0 0' }}>
            {mode === 'vsl'
              ? !lookupFinished ? 'Đang chuyển sang cú pháp ký hiệu…' : 'Chưa có bản cú pháp ký hiệu phù hợp cho kết quả này.'
              : mode === 'simplified'
              ? 'Chưa có bản tiếng Việt dễ hiểu đã được chuẩn hóa cho kết quả này.'
              : mode === 'standard' && !lookupFinished && !result.textStandard
                ? 'Đang kiểm tra cặp câu chuẩn trong bộ dữ liệu…'
                : 'Chưa có bản tiếng Việt chuẩn được xác nhận cho kết quả này.'}
          </p>
        )}
      </div>
      {conversionError && <p role="alert" className="feedback-message">{conversionError}</p>}
      {result.rawTokens.length > 0 && (
        <details style={{ marginTop: 12, fontSize }}>
          <summary>Xem từng token nhận diện</summary>
          <RawTokens tokens={result.rawTokens} fontSize={fontSize} />
        </details>
      )}
    </section>
  )
}

function RecognitionFeedbackForm({
  result,
  fontSize,
}: {
  result: RecognitionResult
  fontSize: number
}) {
  const [adapter] = useState(getRecognitionFeedbackAdapter)
  const navigate = useNavigate()
  const [choice, setChoice] = useState<FeedbackChoice>(null)
  const [correctedLabel, setCorrectedLabel] = useState('')
  const [phase, setPhase] = useState<FeedbackPhase>('idle')
  const [error, setError] = useState('')
  const [receipt, setReceipt] =
    useState<RecognitionFeedbackReceipt | null>(null)

  const controllerRef = useRef<AbortController | null>(null)
  const attemptRef =
    useRef<RecognitionFeedbackSubmission | null>(null)
  const confirmedRef = useRef(false)

  const available = Boolean(adapter && result.resultId && result.signName)
  const locked = phase !== 'idle'

  const canSubmit =
    available &&
    choice !== null &&
    (
      choice === 'correct' ||
      correctedLabel.trim().length > 0
    )

  useEffect(() => {
    return () => {
      const controller = controllerRef.current
      controllerRef.current = null
      controller?.abort()
    }
  }, [])

  async function sendFeedback() {
    const resultId = result.resultId

    if (
      !adapter ||
      !resultId ||
      phase === 'blocked' || phase === 'expired' ||
      controllerRef.current ||
      confirmedRef.current
    ) {
      return
    }

    if (!attemptRef.current && !canSubmit) return

    if (!attemptRef.current) {
      try {
        attemptRef.current = makeRecognitionFeedbackSubmission(
          result, crypto.randomUUID(), choice === 'correct',
          choice === 'incorrect' ? correctedLabel : null,
        )
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Không chuẩn bị được phản hồi. Vui lòng thử lại.')
        return
      }
    }

    const submission = attemptRef.current
    const controller = new AbortController()

    controllerRef.current = controller
    setPhase('sending')
    setError('')

    const timeout = window.setTimeout(() => {
      controller.abort()
    }, 60_000)

    try {
      const response = await submitRecognitionFeedback(
        adapter,
        submission,
        controller.signal,
      )

      if (controllerRef.current !== controller) return

      confirmedRef.current = true
      setReceipt(response)
    } catch (error) {
      if (controllerRef.current !== controller) return

      if (error instanceof AuthExpiredError) {
        setPhase('expired')
        setError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại và nhận diện lại để gửi phản hồi.')
        return
      }
      if (error instanceof FeedbackHttpError && error.status === 422) {
        attemptRef.current = null
        setPhase('idle')
      } else {
        setPhase(error instanceof FeedbackHttpError && error.status === 403 ? 'blocked' : 'failed')
      }
      setError(
        error instanceof Error ? error.message : 'Chưa xác nhận được kết quả gửi phản hồi. Vui lòng thử lại.',
      )
    } finally {
      window.clearTimeout(timeout)

      if (controllerRef.current === controller) {
        controllerRef.current = null
      }
    }
  }

  if (receipt) {
    return (
      <section className="result-feedback">
        <h3>Đã tiếp nhận phản hồi</h3>

        <p
          className="feedback-message"
          style={{ fontSize, lineHeight: 1.7 }}
        >
          Máy chủ đã xác nhận nhận phản hồi của bạn.
        </p>

        <details>
          <summary>Xem mã phản hồi</summary>
          <p
          className="feedback-message"
          style={{ fontSize, overflowWrap: 'anywhere' }}
        >
          Mã phản hồi: {receipt.id}
        </p>
        </details>
      </section>
    )
  }

  return (
    <section
      className="result-feedback"
      aria-labelledby="feedback-title"
      aria-busy={phase === 'sending'}
    >
      <h3 id="feedback-title">Kết quả này có đúng không?</h3>

      <div
        className="result-feedback__actions"
        role="group"
        aria-label="Chọn phản hồi cho kết quả"
      >
        <button
          className={`feedback-button feedback-button--correct ${
            choice === 'correct' ? 'is-selected' : ''
          }`}
          type="button"
          disabled={!available || locked}
          aria-pressed={choice === 'correct'}
          onClick={() => setChoice('correct')}
          style={{ fontSize }}
        >
          <Check size={17} />
          <span>Đúng</span>
        </button>

        <button
          className={`feedback-button feedback-button--incorrect ${
            choice === 'incorrect' ? 'is-selected' : ''
          }`}
          type="button"
          disabled={!available || locked}
          aria-pressed={choice === 'incorrect'}
          onClick={() => setChoice('incorrect')}
          style={{ fontSize }}
        >
          <X size={17} />
          <span>Sai</span>
        </button>
      </div>

      {choice === 'incorrect' && (
        <div style={{ marginTop: 12 }}>
          <label
            htmlFor="recognition-corrected-label"
            style={{
              display: 'block',
              marginBottom: 8,
              fontSize,
              lineHeight: 1.7,
              fontWeight: 600,
            }}
          >
            Theo bạn, ký hiệu đúng là gì?
          </label>

          <input
            id="recognition-corrected-label"
            type="text"
            value={correctedLabel}
            disabled={locked}
            placeholder="Nhập từ hoặc cụm từ đúng"
            aria-describedby="recognition-correction-hint"
            onChange={(event) =>
              setCorrectedLabel(event.target.value)
            }
            style={{
              boxSizing: 'border-box',
              width: '100%',
              minHeight: 44,
              padding: '10px 12px',
              border: '1px solid #d7e3e0',
              borderRadius: 10,
              fontFamily: 'inherit',
              fontSize,
            }}
          />
          <small id="recognition-correction-hint">Tối đa 150 ký tự.</small>
        </div>
      )}

      {!available && (
        <p
          className="feedback-message"
          role="status"
          style={{ fontSize, lineHeight: 1.7 }}
        >
          {!adapter
            ? 'Chức năng gửi phản hồi hiện chưa sẵn sàng.'
            : 'Kết quả này chưa có mã để gửi phản hồi.'}
        </p>
      )}

      {phase === 'sending' && (
        <p
          className="feedback-message"
          role="status"
          style={{ fontSize }}
        >
          Đang gửi phản hồi…
        </p>
      )}

      {error && (
        <p
          role="alert"
          style={{ color: '#b91c1c', fontSize, lineHeight: 1.7 }}
        >
          {error}
        </p>
      )}

      {phase === 'expired' && <button type="button" className="result-retry-button" onClick={() => navigate('/login')}>Đăng nhập lại</button>}

      {available && phase !== 'blocked' && phase !== 'expired' && (
        <button
          className="result-retry-button"
          type="button"
          disabled={
            phase === 'sending' ||
            (phase === 'idle' && !canSubmit)
          }
          onClick={() => void sendFeedback()}
        >
          {phase === 'sending'
            ? 'Đang gửi…'
            : phase === 'failed'
              ? 'Thử gửi lại'
              : 'Gửi phản hồi'}
        </button>
      )}
    </section>
  )
}

export function RecognitionResultPage() {
  const navigate = useNavigate()
  const location = useLocation()

  const [preferences] = useState(loadAccessibilityPreferences)

  const fontSize = getAccessibilityFontSize(preferences.textSize)

  const snapshot = useMemo(
    () => readSnapshot(location.state),
    [location.state],
  )

  const result = snapshot?.result ?? null
  const recognized = snapshot?.state === 'recognized'

  function returnToCamera() {
    navigate('/camera', { replace: true })
  }

  return (
    <AppScreen activeNavigation="camera">
      <div className="result-page">
        <header className="result-header">
          <button
            className="result-back-button"
            type="button"
            aria-label="Quay lại màn nhận diện"
            onClick={returnToCamera}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Kết quả nhận diện</h1>
        </header>

        {!snapshot ? (
          <>
            <section className="result-card">
              <span className="result-card__label" style={{ fontSize }}>
                Chưa có dữ liệu
              </span>

              <h2 style={{ fontSize: Math.max(23, fontSize + 2) }}>
                Chưa có kết quả nhận diện
              </h2>

              <p style={{ fontSize, lineHeight: 1.7 }}>
                Hãy mở camera và thực hiện nhận diện trước
                khi xem kết quả.
              </p>
            </section>

            <button
              className="result-retry-button"
              type="button"
              onClick={returnToCamera}
            >
              Mở camera
            </button>
          </>
        ) : (
          <>
            <div
              className="result-status"
              role="status"
              style={{
                fontSize,
                ...(recognized
                  ? {}
                  : {
                      color: '#72551a',
                      background: '#fff3d0',
                    }),
              }}
            >
              {recognized ? (
                <Check size={14} strokeWidth={2.5} />
              ) : (
                <Clock3 size={14} />
              )}

              <span>{STATE_LABELS[snapshot.state]}</span>
            </div>

            <section className="result-card">
              <span className="result-card__label" style={{ fontSize }}>
                {recognized ? 'Ký hiệu nhận diện' : 'Trạng thái'}
              </span>

              <h2
                style={{
                  fontSize: recognized
                    ? Math.max(30, fontSize + 6)
                    : Math.max(23, fontSize),
                  overflowWrap: 'anywhere',
                }}
              >
                {recognized
                  ? result?.signName
                  : STATE_LABELS[snapshot.state]}
              </h2>

              {!recognized && result?.signName && (
                <p
                  style={{
                    fontSize,
                    lineHeight: 1.7,
                    overflowWrap: 'anywhere',
                  }}
                >
                  Ứng viên chưa được xác nhận: {result.signName}
                </p>
              )}

              {result?.confidence !== null &&
              result?.confidence !== undefined ? (
                <strong style={{ fontSize }}>
                  Điểm tin cậy của mô hình:{' '}
                  {formatConfidence(result.confidence)}
                </strong>
              ) : (
                <p style={{ fontSize }}>Chưa có dữ liệu điểm tin cậy.</p>
              )}

              <p style={{ fontSize, lineHeight: 1.7 }}>
                {STATE_DESCRIPTIONS[snapshot.state]}
              </p>
            </section>

            <p
              style={{
                marginTop: 12,
                color: '#657a77',
                fontSize,
                lineHeight: 1.7,
              }}
            >
              Thời điểm nhận diện:{' '}
              <time dateTime={snapshot.timestamp}>
                {new Date(snapshot.timestamp).toLocaleString('vi-VN')}
              </time>
            </p>

            {result && (
              <RecognitionTextOutput
                key={location.key}
                result={result}
                fontSize={fontSize}
              />
            )}

            {result && result.topK.length > 0 && (
              <section
                className="result-feedback"
                aria-labelledby="recognition-candidates-title"
              >
                <h3 id="recognition-candidates-title">
                  Các ứng viên từ mô hình
                </h3>

                <ol
                  style={{
                    display: 'grid',
                    gap: 10,
                    margin: 0,
                    paddingLeft: 22,
                  }}
                >
                  {result.topK.map((candidate, index) => (
                    <li
                      key={`${candidate.signId ?? candidate.signName}:${index}`}
                    >
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          justifyContent: 'space-between',
                          alignItems: 'baseline',
                          gap: 12,
                          fontSize,
                          lineHeight: 1.7,
                        }}
                      >
                        <span style={{ overflowWrap: 'anywhere' }}>
                          {candidate.signName}
                        </span>

                        <span>
                          {candidate.confidence === null
                            ? 'Chưa có điểm'
                            : formatConfidence(candidate.confidence)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {recognized && result && (
              <RecognitionFeedbackForm
                key={`${location.key}:${result.resultId ?? ''}`}
                result={result}
                fontSize={fontSize}
              />
            )}

            <button
              className="result-retry-button"
              type="button"
              onClick={returnToCamera}
            >
              Quay lại camera
            </button>
          </>
        )}
      </div>
    </AppScreen>
  )
}
