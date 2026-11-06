import { startWhenCameraReady } from '../camera-readiness'
import { Play, RotateCcw, Square, X } from 'lucide-react'
import {
  useEffect,
  useCallback,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { useNavigate } from 'react-router-dom'

import {
  getRecognitionAdapter,
  parseRecognitionSnapshot,
  type RecognitionRuntimeState,
  type RecognitionSession,
  type RecognitionSnapshot,
} from '../recognition.adapter'

type RuntimePhase = 'idle' | 'starting' | 'running' | 'failed'

interface ActiveRuntime {
  controller: AbortController
  session: RecognitionSession | null
  timer: number | null
  disposed: boolean
}

const STATE_LABELS: Record<RecognitionRuntimeState, string> = {
  idle: 'Đang chờ dữ liệu nhận diện.',
  no_hand: 'Chưa phát hiện bàn tay trong khung hình.',
  processing: 'Đang xử lý ký hiệu…',
  low_confidence: 'Chưa đủ độ tin cậy để xác nhận ký hiệu.',
  unknown: 'Chưa nhận diện được ký hiệu này.',
  recognized: 'Đã nhận diện được ký hiệu.',
  model_error: 'Nhận diện gặp lỗi. Vui lòng thử lại.',
}

function disposeSession(session: RecognitionSession | null): void {
  try {
    session?.dispose()
  } catch {
    // Tiếp tục cleanup khi adapter gặp lỗi lúc dispose.
  }
}

function closeRuntime(runtime: ActiveRuntime | null): void {
  if (!runtime || runtime.disposed) return

  runtime.disposed = true

  if (runtime.timer !== null) {
    window.clearTimeout(runtime.timer)
    runtime.timer = null
  }

  runtime.controller.abort()
  disposeSession(runtime.session)
  runtime.session = null
}

export function RecognitionRuntimePanel({
  videoRef,
  offlineMode = false,
}: {
  videoRef: RefObject<HTMLVideoElement | null>
  offlineMode?: boolean
}) {
  const navigate = useNavigate()

  const [adapter] = useState(() => { const value = getRecognitionAdapter(); return offlineMode && value?.processingMode !== 'on_device' ? null : value })
  const [phase, setPhase] = useState<RuntimePhase>('idle')
  const [snapshot, setSnapshot] =
    useState<RecognitionSnapshot | null>(null)
  const [error, setError] = useState('')
  const [accepted, setAccepted] = useState<RecognitionSnapshot | null>(null)

  const runtimeRef = useRef<ActiveRuntime | null>(null)

  useEffect(() => {
    return () => {
      const runtime = runtimeRef.current
      runtimeRef.current = null
      closeRuntime(runtime)
    }
  }, [])

  function stopRecognition() {
    const runtime = runtimeRef.current
    runtimeRef.current = null

    closeRuntime(runtime)

    setPhase('idle')
    setSnapshot(null)
    setAccepted(null)
    setError('')
  }

  const startRecognition = useCallback(async () => {
    if (!adapter || runtimeRef.current) return

    const video = videoRef.current

    if (
      !video ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      !(video.srcObject instanceof MediaStream) ||
      !video.srcObject.getVideoTracks().some(
        (track) => track.readyState === 'live',
      )
    ) {
      setError(
        'Camera chưa có hình ảnh sẵn sàng. ' +
          'Hãy phát hình camera rồi thử lại.',
      )
      return
    }

    const runtime: ActiveRuntime = {
      controller: new AbortController(),
      session: null,
      timer: null,
      disposed: false,
    }

    runtimeRef.current = runtime
    setPhase('starting')
    setSnapshot(null)
    setAccepted(null)
    setError('')

    function isCurrent(): boolean {
      return (
        runtimeRef.current === runtime &&
        !runtime.disposed &&
        !runtime.controller.signal.aborted
      )
    }

    function fail(message: string) {
      if (!isCurrent()) return

      runtimeRef.current = null
      closeRuntime(runtime)

      setSnapshot(null)
      setPhase('failed')
      setError(message)
    }

    runtime.timer = window.setTimeout(() => {
      fail('Khởi động nhận diện quá lâu. Vui lòng thử lại.')
    }, 90_000)

    try {
      const session = await adapter.start(video, {
        signal: runtime.controller.signal,

        onUpdate(value) {
          if (!isCurrent()) return

          try {
            const nextSnapshot = parseRecognitionSnapshot(value)

            if (nextSnapshot.state === 'model_error') {
              fail('Nhận diện gặp lỗi. Vui lòng thử lại.')
              return
            }

            setSnapshot(nextSnapshot)
            if (nextSnapshot.state === 'recognized') setAccepted(nextSnapshot)
          } catch {
            fail('Không đọc được dữ liệu nhận diện. Vui lòng thử lại.')
          }
        },

        onError() {
          fail('Không chạy được nhận diện. Vui lòng thử lại.')
        },
      })

      if (!session || typeof session.dispose !== 'function') {
        throw new Error('Phiên nhận diện không hợp lệ.')
      }

      if (!isCurrent()) {
        disposeSession(session)
        return
      }

      runtime.session = session

      if (runtime.timer !== null) {
        window.clearTimeout(runtime.timer)
        runtime.timer = null
      }

      setPhase('running')
    } catch {
      fail('Không khởi động được nhận diện. Hãy kiểm tra mạng và tải tài nguyên tại mục Ngoại tuyến rồi thử lại.')
    }
  }, [adapter, videoRef])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !adapter) return
    return startWhenCameraReady(video, () => { void startRecognition() })
  }, [adapter, videoRef, startRecognition])

  function viewResult() {
    const resultToView = accepted ?? snapshot
    if (!resultToView) return

    try {
      const resultSnapshot = parseRecognitionSnapshot(resultToView)

      stopRecognition()

      navigate('/recognition-result', {
        state: { snapshot: resultSnapshot },
      })
    } catch {
      setError('Không mở được kết quả nhận diện. Vui lòng thử lại.')
    }
  }

  const active = phase === 'starting' || phase === 'running'

  const diagnostics = snapshot?.diagnostics
  const statusMessage =
    phase === 'failed'
      ? STATE_LABELS.model_error
      : phase === 'starting'
        ? 'Đang tải mô hình và khởi động nhận diện… Lần đầu có thể cần thêm thời gian.'
        : snapshot
          ? STATE_LABELS[snapshot.state]
          : phase === 'running'
            ? STATE_LABELS.idle
            : 'Chưa bắt đầu nhận diện.'

  const recognizedResult =
    accepted?.result ?? (snapshot?.state === 'recognized' ? snapshot.result : null)

  const canViewResult =
    accepted !== null || snapshot !== null &&
    (
      snapshot.state === 'recognized' ||
      snapshot.state === 'low_confidence' ||
      snapshot.state === 'unknown'
    )

  return (
    <section
      aria-label="Trạng thái nhận diện"
      style={{ marginTop: 14 }}
    >
      {!adapter ? (
        <>
          <p
            role="status"
            style={{
              padding: 12,
              borderRadius: 10,
              background: '#fff3d0',
              color: '#72551a',
              fontSize: 12,
              lineHeight: 1.6,
            }}
          >
            Nhận diện hiện chưa sẵn sàng.
            Bạn vẫn có thể xem trước và đổi camera.
          </p>

          <button className="camera-icon-button camera-icon-button--primary"
            type="button" disabled aria-label="Nhận diện chưa sẵn sàng" title="Nhận diện chưa sẵn sàng">
            <Play size={24} aria-hidden="true" />
          </button>
        </>
      ) : (
        <>
          <p role="status" aria-live="polite">
            {statusMessage}
          </p>

          {diagnostics && <p className="camera-privacy-note" role="status">
            Đã xử lý {diagnostics.framesProcessed} khung hình · Thân trên: {diagnostics.poseDetected ? 'đã thấy' : 'chưa thấy'} · Tay trái: {diagnostics.leftHandDetected ? 'đã thấy' : 'chưa thấy'} · Tay phải: {diagnostics.rightHandDetected ? 'đã thấy' : 'chưa thấy'}
          </p>}
          {phase === 'running' && diagnostics && !diagnostics.poseDetected && <p>Hãy lùi camera để thấy vai và thân trên; chỉ đưa bàn tay sát camera chưa đủ để mô hình xử lý.</p>}
          {snapshot?.result && snapshot.state !== 'recognized' && snapshot.result.topK.length > 0 && <details><summary>Gợi ý chưa được xác nhận</summary><p>Đây là dự đoán độ tin cậy thấp, chưa được chuyển thành văn bản.</p><ul>{snapshot.result.topK.map((candidate, index) => <li key={index}>{candidate.signName}: {candidate.confidence === null ? 'chưa có điểm' : `${Math.round(candidate.confidence * 100)}%`}</li>)}</ul></details>}

          {recognizedResult?.signName && (
            <section className="result-card">
              <span className="result-card__label">
                Ký hiệu vừa nhận diện
              </span>

              <h2 style={{ overflowWrap: 'anywhere' }}>
                {recognizedResult.signName}
              </h2>

              {recognizedResult.confidence !== null && (
                <strong>
                  Điểm tin cậy của mô hình:{' '}
                  {Math.round(recognizedResult.confidence * 100)}%
                </strong>
              )}
            </section>
          )}

          {error && (
            <p role="alert" style={{ color: '#b91c1c' }}>
              {error}
            </p>
          )}

          {canViewResult && !offlineMode && (
            <button className="result-retry-button"
              type="button" onClick={viewResult}>
              Xem kết quả chi tiết
            </button>
          )}

          <div className="recognition-primary-controls" role="group" aria-label="Điều khiển nhận diện">
            {active ? (
              <button className="camera-icon-button camera-icon-button--primary"
                type="button" onClick={stopRecognition}
                aria-label={phase === 'starting' ? 'Hủy khởi động nhận diện' : 'Dừng nhận diện'}
                title={phase === 'starting' ? 'Hủy' : 'Dừng nhận diện'}>
                {phase === 'starting' ? <X size={24} aria-hidden="true" /> : <Square size={22} fill="currentColor" aria-hidden="true" />}
              </button>
            ) : (
              <button className="camera-icon-button camera-icon-button--primary"
                type="button" onClick={() => void startRecognition()}
                aria-label={phase === 'failed' ? 'Thử nhận diện lại' : 'Bắt đầu nhận diện'}
                title={phase === 'failed' ? 'Thử lại' : 'Bắt đầu nhận diện'}>
                {phase === 'failed' ? <RotateCcw size={23} aria-hidden="true" /> : <Play size={24} fill="currentColor" aria-hidden="true" />}
                <span>{phase === 'failed' ? 'Thử nhận diện lại' : 'Bắt đầu nhận diện'}</span>
              </button>
            )}
          </div>

        </>
      )}
    </section>
  )
}
