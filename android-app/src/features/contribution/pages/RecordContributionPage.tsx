import {
  ChevronLeft,
  Circle,
  RotateCcw,
  Square,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import {
  clearContributionDraft,
  saveContributionDraft,
} from '../contribution.draft'

import '../contribution.css'

type RecordingState =
  | 'idle'
  | 'requesting'
  | 'ready'
  | 'recording'
  | 'stopping'
  | 'recorded'

function formatDuration(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds))

  return `${Math.floor(value / 60)
    .toString()
    .padStart(2, '0')}:${(value % 60)
    .toString()
    .padStart(2, '0')}`
}

function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => {
    track.onended = null
    track.stop()
  })
}

function getCameraError(error: unknown): string {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
        return (
          'Chưa được cấp quyền camera. Hãy cho phép trang ' +
          'sử dụng camera trong cài đặt trình duyệt rồi thử lại.'
        )

      case 'NotFoundError':
        return 'Không tìm thấy camera trên thiết bị.'

      case 'NotReadableError':
        return (
          'Không mở được camera. Hãy đóng ứng dụng đang ' +
          'sử dụng camera rồi thử lại.'
        )

      case 'OverconstrainedError':
        return 'Camera không hỗ trợ cấu hình quay này.'

      case 'SecurityError':
        return 'Trình duyệt đang chặn quyền sử dụng camera.'
    }
  }

  return 'Không mở được camera. Vui lòng thử lại.'
}

function getRecorderOptions(): MediaRecorderOptions | undefined {
  const mimeType = [
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ].find((type) => MediaRecorder.isTypeSupported(type))

  return mimeType ? { mimeType } : undefined
}

export function RecordContributionPage() {
  const navigate = useNavigate()

  const [state, setState] = useState<RecordingState>('idle')
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const previewUrlRef = useRef<string | null>(null)
  const recordedVideoRef = useRef<Blob | null>(null)
  const durationRef = useRef(0)
  const requestRef = useRef(0)
  const requestingRef = useRef(false)
  const startedAtRef = useRef(0)

  function releaseCamera() {
    stopStream(streamRef.current)
    streamRef.current = null
    setStream(null)
  }

  function clearPreview() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
    }

    previewUrlRef.current = null
    recordedVideoRef.current = null
    durationRef.current = 0
    setPreviewUrl(null)
  }

  useEffect(() => {
    clearContributionDraft()

    return () => {
      requestRef.current += 1

      const recorder = recorderRef.current
      recorderRef.current = null

      if (recorder) {
        recorder.ondataavailable = null
        recorder.onstop = null
        recorder.onerror = null

        if (recorder.state !== 'inactive') {
          recorder.stop()
        }
      }

      stopStream(streamRef.current)
      streamRef.current = null
      recordedVideoRef.current = null

      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
        previewUrlRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    const video = videoRef.current

    if (!video || !stream) return

    video.srcObject = stream
    void video.play().catch(() => {
      // Có thể phát thủ công bằng điều khiển video.
    })

    return () => {
      video.srcObject = null
    }
  }, [stream])

  useEffect(() => {
    if (state !== 'recording') return

    const timer = window.setInterval(() => {
      setSeconds(
        Math.floor((performance.now() - startedAtRef.current) / 1000),
      )
    }, 250)

    return () => window.clearInterval(timer)
  }, [state])

  async function openCamera() {
    if (requestingRef.current || recorderRef.current) return

    setError('')

    if (!window.isSecureContext) {
      setError('Hãy mở ứng dụng bằng HTTPS hoặc localhost để dùng camera.')
      return
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Trình duyệt này chưa hỗ trợ truy cập camera.')
      return
    }

    if (typeof MediaRecorder === 'undefined') {
      setError('Trình duyệt này chưa hỗ trợ quay video.')
      return
    }

    requestingRef.current = true
    const requestId = ++requestRef.current

    clearContributionDraft()
    clearPreview()
    releaseCamera()
    setSeconds(0)
    setState('requesting')

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'user' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      })

      if (requestId !== requestRef.current) {
        stopStream(nextStream)
        return
      }

      streamRef.current = nextStream
      setStream(nextStream)

      nextStream.getVideoTracks().forEach((track) => {
        track.onended = () => {
          if (streamRef.current !== nextStream) return

          setError(
            'Camera đã ngắt kết nối. Hãy kiểm tra video hoặc mở camera lại.',
          )

          const recorder = recorderRef.current

          if (recorder && recorder.state !== 'inactive') {
            setState('stopping')
            recorder.stop()
          } else if (!recorder) {
            releaseCamera()
            setState('idle')
          }
        }
      })

      setState('ready')
    } catch (cause) {
      if (requestId !== requestRef.current) return

      releaseCamera()
      setError(getCameraError(cause))
      setState('idle')
    } finally {
      if (requestId === requestRef.current) {
        requestingRef.current = false
      }
    }
  }

  function startRecording() {
    const currentStream = streamRef.current

    if (!currentStream || recorderRef.current) return

    const hasLiveCamera = currentStream.getVideoTracks().some(
      (track) => track.readyState === 'live',
    )

    if (!hasLiveCamera) {
      releaseCamera()
      setError('Camera đã ngắt kết nối. Vui lòng mở camera lại.')
      setState('idle')
      return
    }

    setError('')

    const chunks: Blob[] = []
    let failed = false

    try {
      const recorder = new MediaRecorder(
        currentStream,
        getRecorderOptions(),
      )

      recorderRef.current = recorder

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunks.push(event.data)
        }
      }

      recorder.onerror = () => {
        if (recorderRef.current !== recorder) return

        failed = true
        setError('Quá trình quay gặp lỗi. Vui lòng quay lại.')
        releaseCamera()
      }

      recorder.onstop = () => {
        if (recorderRef.current !== recorder) return

        recorderRef.current = null
        releaseCamera()

        const duration = Math.max(
          0,
          (performance.now() - startedAtRef.current) / 1000,
        )

        const blob = new Blob(chunks, {
          type: recorder.mimeType || chunks[0]?.type || 'video/webm',
        })

        if (failed || blob.size === 0) {
          setError('Không tạo được video. Vui lòng mở camera và quay lại.')
          setState('idle')
          return
        }

        clearPreview()

        const url = URL.createObjectURL(blob)

        recordedVideoRef.current = blob
        durationRef.current = duration
        previewUrlRef.current = url

        setSeconds(Math.floor(duration))
        setPreviewUrl(url)
        setState('recorded')
      }

      recorder.start(1000)
      startedAtRef.current = performance.now()
      setSeconds(0)
      setState('recording')
    } catch {
      const recorder = recorderRef.current
      recorderRef.current = null

      if (recorder) {
        recorder.ondataavailable = null
        recorder.onstop = null
        recorder.onerror = null

        if (recorder.state !== 'inactive') {
          recorder.stop()
        }
      }

      releaseCamera()
      setError('Không bắt đầu quay được. Vui lòng mở camera và thử lại.')
      setState('idle')
    }
  }

  function stopRecording() {
    const recorder = recorderRef.current

    if (!recorder || recorder.state !== 'recording') return

    setState('stopping')
    recorder.stop()
  }

  function continueToSubmit() {
    const video = recordedVideoRef.current

    if (!video || video.size === 0) {
      setError('Không tìm thấy video. Vui lòng quay lại.')
      return
    }

    try {
      const draft = saveContributionDraft(
        video,
        durationRef.current,
      )

      navigate('/contribute/submit', {
        state: { draftId: draft.id },
      })
    } catch {
      setError('Không chuẩn bị được video. Vui lòng thử lại.')
    }
  }

  return (
    <AppScreen activeNavigation="profile" showNavigation={false}>
      <div className="contribution-record-page">
        <header className="contribution-header">
          <button
            className="contribution-back"
            type="button"
            aria-label="Quay lại trang đóng góp"
            onClick={() => navigate('/contribute')}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Quay video đóng góp</h1>
        </header>

        <section className="contribution-record-guide">
          <h2>Hướng dẫn quay</h2>

          <div className="contribution-guide-list">
            <span>Giữ phần thân trên và hai tay trong khung hình</span>
            <span>Đảm bảo khuôn mặt và bàn tay đủ sáng</span>
            <span>Không để người khác xuất hiện trong video</span>
            <span>Thực hiện ký hiệu rõ ràng và tự nhiên</span>
          </div>
        </section>

        <section
          className={`contribution-camera-preview ${
            state === 'recording' ? 'is-recording' : ''
          }`}
          aria-label="Khung quay video đóng góp"
          style={{
            position: 'relative',
            overflow: 'hidden',
            background: '#111827',
          }}
        >
          {previewUrl ? (
            <video
              key={previewUrl}
              src={previewUrl}
              controls
              playsInline
              preload="metadata"
              aria-label="Video vừa quay"
              onError={() =>
                setError('Không phát được video vừa quay. Vui lòng quay lại.')
              }
              style={{
                display: 'block',
                width: '100%',
                height: '100%',
                objectFit: 'contain',
              }}
            />
          ) : (
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              controls={state === 'ready'}
              aria-label="Hình ảnh camera trực tiếp"
              style={{
                display: 'block',
                width: '100%',
                height: '100%',
                objectFit: 'contain',
              }}
            />
          )}

          {!previewUrl && (
            <div
              className="contribution-camera-top"
              style={{
                position: 'absolute',
                inset: '12px 12px auto',
                zIndex: 2,
                pointerEvents: 'none',
              }}
            >
              {state === 'recording' ? (
                <span className="contribution-record-status">
                  <span />
                  REC
                </span>
              ) : (
                <span>
                  {state === 'requesting'
                    ? 'Đang mở camera…'
                    : stream
                      ? 'Camera trực tiếp'
                      : 'Camera chưa bật'}
                </span>
              )}

              <strong>{formatDuration(seconds)}</strong>
            </div>
          )}
        </section>

        {error && (
          <p role="alert" style={{ color: '#b91c1c' }}>
            {error}
          </p>
        )}

        {state === 'idle' && (
          <button
            className="contribution-record-main-button"
            type="button"
            onClick={() => void openCamera()}
          >
            Mở camera
          </button>
        )}

        {state === 'requesting' && (
          <p role="status">
            Vui lòng cấp quyền camera trong trình duyệt.
          </p>
        )}

        {state === 'ready' && (
          <button
            className="contribution-record-main-button"
            type="button"
            onClick={startRecording}
          >
            <Circle size={18} fill="currentColor" />
            <span>Bắt đầu quay</span>
          </button>
        )}

        {state === 'recording' && (
          <button
            className={
              'contribution-record-main-button ' +
              'contribution-record-main-button--stop'
            }
            type="button"
            onClick={stopRecording}
          >
            <Square size={17} fill="currentColor" />
            <span>Dừng quay</span>
          </button>
        )}

        {state === 'stopping' && (
          <p role="status">Đang xử lý video…</p>
        )}

        {state === 'recorded' && (
          <>
            <p>Thời lượng: {formatDuration(seconds)}</p>

            <div className="contribution-record-actions">
              <button
                className="contribution-secondary-button"
                type="button"
                onClick={() => void openCamera()}
              >
                <RotateCcw size={17} />
                <span>Quay lại</span>
              </button>

              <button
                className="contribution-primary-button"
                type="button"
                onClick={continueToSubmit}
              >
                Tiếp tục
              </button>
            </div>
          </>
        )}

        <p className="contribution-record-note">
          Video chưa được gửi lên hệ thống. Nhấn Tiếp tục để
          xem lại và chọn mục đích sử dụng. Tải lại trang sẽ
          làm mất video chưa gửi.
        </p>
      </div>
    </AppScreen>
  )
}