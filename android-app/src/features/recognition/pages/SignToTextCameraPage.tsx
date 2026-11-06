import { previewIsMirrored } from '../camera-preview'
import { SupportedVocabulary } from '../components/SupportedVocabulary'
import { Camera, CameraOff, ChevronLeft, FlipHorizontal2, SwitchCamera, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { AppScreen } from '../../../components/layout/AppScreen'
import { RecognitionRuntimePanel } from '../components/RecognitionRuntimePanel'

import '../recognition.css'

type CameraState = 'idle' | 'opening' | 'active'

interface CameraDevice {
  id: string
  label: string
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
        return 'Không tìm thấy camera đã chọn. Hãy thử mở camera lại.'

      case 'NotReadableError':
        return (
          'Không mở được camera. Hãy đóng ứng dụng đang ' +
          'sử dụng camera rồi thử lại.'
        )

      case 'OverconstrainedError':
        return (
          'Không sử dụng được camera đã chọn. ' +
          'Bạn có thể mở lại camera mặc định.'
        )

      case 'SecurityError':
        return 'Trình duyệt đang chặn quyền truy cập camera.'
    }
  }

  return 'Không mở được camera. Vui lòng thử lại.'
}

export function SignToTextCameraPage({ offlineMode = false }: { offlineMode?: boolean }) {
  const navigate = useNavigate()

  const [state, setState] = useState<CameraState>('idle')
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState('')
  const [devices, setDevices] = useState<CameraDevice[]>([])
  const [deviceId, setDeviceId] = useState('')
  const [cameraLabel, setCameraLabel] = useState('')
  const [deviceMessage, setDeviceMessage] = useState('')
  const [canSelectDevice, setCanSelectDevice] = useState(false)
  const [canSelectFacing, setCanSelectFacing] = useState(false)
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user')
  const [mirrorOverride, setMirrorOverride] = useState<boolean | null>(null)
  const mirrored = previewIsMirrored(facingMode, mirrorOverride)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const requestRef = useRef(0)
  const openingRef = useRef(false)

  function stopCamera() {
    requestRef.current += 1
    openingRef.current = false

    stopStream(streamRef.current)
    streamRef.current = null

    setStream(null)
    setDeviceId('')
    setCameraLabel('')
    setState('idle')
  }

  useEffect(() => {
    return () => {
      requestRef.current += 1
      stopStream(streamRef.current)
      streamRef.current = null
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
      video.pause()
      video.srcObject = null
    }
  }, [stream])

  useEffect(() => {
    if (!stream) return

    const mediaDevices = navigator.mediaDevices
    let active = true
    let sequence = 0

    async function refreshDevices() {
      const currentSequence = ++sequence

      if (!mediaDevices.enumerateDevices) {
        setDevices([])
        setDeviceMessage(
          'Trình duyệt chưa cung cấp danh sách camera. ' +
          'Bạn vẫn có thể dùng camera hiện tại.',
        )
        return
      }

      try {
        const available = await mediaDevices.enumerateDevices()

        if (
          !active ||
          currentSequence !== sequence ||
          streamRef.current !== stream
        ) {
          return
        }

        const unique = new Map<string, CameraDevice>()

        available.forEach((device) => {
          if (
            device.kind !== 'videoinput' ||
            !device.deviceId ||
            unique.has(device.deviceId)
          ) {
            return
          }

          unique.set(device.deviceId, {
            id: device.deviceId,
            label: device.label.trim() || `Camera ${unique.size + 1}`,
          })
        })

        const cameras = [...unique.values()]
        setDevices(cameras)

        setDeviceMessage(
          cameras.length < 2
            ? 'Trình duyệt hiện chỉ cung cấp tối đa một camera để chọn.'
            : '',
        )
      } catch {
        if (
          !active ||
          currentSequence !== sequence ||
          streamRef.current !== stream
        ) {
          return
        }

        setDevices([])
        setDeviceMessage(
          'Chưa lấy được danh sách camera. ' +
          'Bạn vẫn có thể dùng camera hiện tại.',
        )
      }
    }

    function handleDeviceChange() {
      void refreshDevices()
    }

    void refreshDevices()
    mediaDevices.addEventListener('devicechange', handleDeviceChange)

    return () => {
      active = false
      mediaDevices.removeEventListener(
        'devicechange',
        handleDeviceChange,
      )
    }
  }, [stream])

  async function openCamera(requestedDeviceId?: string, requestedFacing?: 'user' | 'environment') {
    if (openingRef.current) return
    if (!requestedDeviceId && !requestedFacing && streamRef.current) return
    if (requestedDeviceId === deviceId && streamRef.current) return

    setError('')

    if (!window.isSecureContext) {
      setError('Hãy mở ứng dụng bằng HTTPS hoặc localhost để dùng camera.')
      return
    }

    const mediaDevices = navigator.mediaDevices

    if (!mediaDevices?.getUserMedia) {
      setError('Trình duyệt này chưa hỗ trợ truy cập camera.')
      return
    }

    const supportsDeviceSelection = Boolean(
      mediaDevices.getSupportedConstraints?.().deviceId,
    )

    setCanSelectDevice(supportsDeviceSelection)
    setCanSelectFacing(Boolean(mediaDevices.getSupportedConstraints?.().facingMode))

    if (requestedDeviceId && !supportsDeviceSelection) {
      setError('Trình duyệt chưa hỗ trợ chọn camera cụ thể.')
      return
    }

    openingRef.current = true
    const requestId = ++requestRef.current

    stopStream(streamRef.current)
    streamRef.current = null

    setStream(null)
    setDeviceId('')
    setCameraLabel('')
    setDevices([])
    setDeviceMessage('')
    setState('opening')

    try {
      const nextStream = await mediaDevices.getUserMedia({
        audio: false,
        video: {
          ...(requestedDeviceId
            ? { deviceId: { exact: requestedDeviceId } }
            : { facingMode: requestedFacing ? { exact: requestedFacing } : { ideal: facingMode } }),
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      })

      if (requestId !== requestRef.current) {
        stopStream(nextStream)
        return
      }

      const liveTracks = nextStream.getVideoTracks().filter(
        (track) => track.readyState === 'live',
      )

      const track = liveTracks[0]

      if (!track) {
        stopStream(nextStream)
        setError('Camera chưa cung cấp hình ảnh. Vui lòng thử lại.')
        setState('idle')
        return
      }

      const settings = track.getSettings()
      if (requestedDeviceId || requestedFacing) setMirrorOverride(null)
      setFacingMode(settings.facingMode === 'environment' ? 'environment' : settings.facingMode === 'user' ? 'user' : requestedFacing ?? 'user')

      if (
        requestedDeviceId &&
        settings.deviceId &&
        settings.deviceId !== requestedDeviceId
      ) {
        stopStream(nextStream)

        throw new DOMException(
          'Camera selection was not applied',
          'OverconstrainedError',
        )
      }

      streamRef.current = nextStream

      liveTracks.forEach((liveTrack) => {
        liveTrack.onended = () => {
          if (streamRef.current !== nextStream) return

          stopCamera()
          setError('Camera đã ngắt kết nối. Vui lòng mở lại.')
        }
      })

      setDeviceId(settings.deviceId || requestedDeviceId || '')
      setCameraLabel(track.label || 'Camera đang sử dụng')
      setStream(nextStream)
      setState('active')
    } catch (cause) {
      if (requestId !== requestRef.current) return

      stopStream(streamRef.current)
      streamRef.current = null

      setStream(null)
      setDeviceId('')
      setCameraLabel('')
      setState('idle')
      setError(getCameraError(cause))
    } finally {
      if (requestId === requestRef.current) {
        openingRef.current = false
      }
    }
  }

  function switchCamera() {
    if (state === 'opening') return

    const nextFacing = facingMode === 'user' ? 'environment' : 'user'
    if (state === 'idle') {
      // Choose the preferred camera before asking for device permissions.
      setFacingMode(nextFacing)
      return
    }

    if (canSelectFacing) {
      void openCamera(undefined, nextFacing)
      return
    }

    if (!canSelectDevice || devices.length < 2) {
      setError('Trình duyệt không hỗ trợ đổi camera trên thiết bị này.')
      return
    }

    const currentIndex = devices.findIndex(
      (device) => device.id === deviceId,
    )

    const nextIndex =
      currentIndex < 0 ? 0 : (currentIndex + 1) % devices.length

    const nextDevice = devices[nextIndex]

    if (nextDevice) {
      void openCamera(nextDevice.id)
    }
  }

  const statusLabel =
    state === 'opening'
      ? 'Đang mở camera…'
      : state === 'active'
        ? 'Camera đã bật'
        : 'Camera chưa bật'

  return (
    <AppScreen activeNavigation="camera" showNavigation={!offlineMode}>
      <div className="camera-page camera-page--focused">
        <header className="camera-header">
          <button
            className="camera-back-button"
            type="button"
            aria-label="Quay lại trang chủ"
            onClick={() => navigate(offlineMode ? '/offline' : '/home')}
          >
            <ChevronLeft size={22} strokeWidth={2.4} />
          </button>

          <h1>Nhận diện ký hiệu</h1>
        </header>

        <div className="recognition-status" role="status">
          <span
            className="recognition-status__dot"
            style={{
              background:
                state === 'active'
                  ? '#18a878'
                  : state === 'opening'
                    ? '#d49a20'
                    : '#83938f',
            }}
          />

          <span>{statusLabel}</span>
        </div>

        <section
          className="camera-preview"
          aria-label="Khung xem trước camera"
          style={{
            height: 'clamp(300px, 55vh, 480px)',
            minHeight: 300,
            padding: 0,
            background: '#111827',
          }}
        >
          <video
            ref={videoRef}
            className="camera-video"
            data-mirrored={mirrored}
            autoPlay
            muted
            playsInline
            aria-label="Hình ảnh camera trực tiếp"
            onError={() => {
              if (!streamRef.current) return

              stopCamera()
              setError('Không hiển thị được camera. Vui lòng mở lại.')
            }}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              // Preview only: MediaPipe receives the unmodified video pixels.
              transform: mirrored ? 'scaleX(-1)' : 'none',
            }}
          />

          <span
            className="camera-preview__label"
            style={{
              position: 'absolute',
              top: 16,
              left: 16,
              padding: '6px 10px',
              borderRadius: 8,
              background: 'rgba(0, 0, 0, 0.5)',
              pointerEvents: 'none',
            }}
          >
            {state === 'active'
              ? 'CAMERA TRỰC TIẾP'
              : state === 'opening'
                ? 'ĐANG MỞ CAMERA'
                : 'CAMERA CHƯA BẬT'}
          </span>

          <div
            className="camera-guide"
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              pointerEvents: 'none',
            }}
          >
            <span className="camera-guide__corner camera-guide__corner--top-left" />
            <span className="camera-guide__corner camera-guide__corner--top-right" />
            <span className="camera-guide__corner camera-guide__corner--bottom-left" />
            <span className="camera-guide__corner camera-guide__corner--bottom-right" />

            {state !== 'active' && (
              <p>
                {state === 'opening'
                  ? 'Vui lòng chờ mở camera'
                  : 'Mở camera để xem hình ảnh trực tiếp'}
              </p>
            )}
          </div>
        </section>

        {error && (
          <p role="alert" style={{ color: '#b91c1c' }}>
            {error}
          </p>
        )}

        {state === 'active' && <p className="camera-privacy-note" role="status">
          {cameraLabel}{deviceMessage ? ` · ${deviceMessage}` : ''}
        </p>}

        <div className="camera-primary-controls" role="group" aria-label="Điều khiển camera">
          <button className="camera-icon-button" type="button"
            aria-label={mirrored ? 'Tắt chế độ gương' : 'Bật chế độ gương'}
            title={mirrored ? 'Tắt chế độ gương' : 'Bật chế độ gương'}
            aria-pressed={mirrored}
            onClick={() => setMirrorOverride(value => !previewIsMirrored(facingMode, value))}>
            <FlipHorizontal2 size={24} aria-hidden="true" />
          </button>
          {state === 'idle' && (
            <button
              className="camera-icon-button"
              type="button"
              aria-label={facingMode === 'user' ? 'Chọn camera sau' : 'Chọn camera trước'}
              title={facingMode === 'user' ? 'Chọn camera sau' : 'Chọn camera trước'}
              onClick={switchCamera}
            >
              <SwitchCamera size={24} aria-hidden="true" />
            </button>
          )}
          {state === 'idle' && (
            <button
              className="camera-icon-button camera-icon-button--primary"
              type="button"
              aria-label={error ? 'Thử mở camera lại' : 'Mở camera'}
              title={error ? 'Thử mở camera lại' : 'Mở camera'}
              onClick={() => void openCamera()}
            >
              <Camera size={25} aria-hidden="true" />
            </button>
          )}
          {state === 'opening' && (
            <button className="camera-icon-button" type="button"
              aria-label="Hủy mở camera" title="Hủy mở camera" onClick={stopCamera}>
              <X size={24} aria-hidden="true" />
            </button>
          )}
          {state === 'active' && (
            <>
              {(
                <button className="camera-icon-button" type="button"
                  aria-label={facingMode === 'user' ? 'Chuyển camera sau' : 'Chuyển camera trước'}
                  title={facingMode === 'user' ? 'Chuyển camera sau' : 'Chuyển camera trước'}
                  onClick={switchCamera}
                  disabled={!canSelectFacing && !(canSelectDevice && devices.length > 1)}>
                  <SwitchCamera size={24} aria-hidden="true" />
                </button>
              )}
              <button className="camera-icon-button" type="button"
                aria-label="Tắt camera" title="Tắt camera" onClick={stopCamera}>
                <CameraOff size={24} aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        {state === 'active' && (
          <>
            {stream && (
              <RecognitionRuntimePanel
                key={stream.id}
                videoRef={videoRef}
                offlineMode={offlineMode}
              />
            )}
          </>
        )}

        {state === 'idle' && (
          <p className="camera-privacy-note camera-privacy-note--compact" role="status">
            Đã chọn ưu tiên camera {facingMode === 'user' ? 'trước' : 'sau'}. Nhấn nút camera để bật.
          </p>
        )}
        <p className="camera-privacy-note camera-privacy-note--compact">
          {mirrored ? 'Xem trước dạng gương.' : 'Xem trước không lật.'} Nút lật chỉ đổi hình xem trước, không đổi dữ liệu nhận diện.
          {' '}Khi camera có hình, nhận diện tự khởi động.
        </p>
        <SupportedVocabulary />
        <p className="camera-privacy-note camera-privacy-note--compact">
          Giữ hai tay, mặt và thân trên trong khung hình đủ sáng.
          {' '}Camera tự tắt khi rời trang.
          {offlineMode && ' Video không được gửi lên máy chủ.'}
        </p>
      </div>
    </AppScreen>
  )
}
