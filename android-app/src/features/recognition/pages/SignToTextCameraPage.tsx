import { ChevronLeft, SwitchCamera } from 'lucide-react'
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

export function SignToTextCameraPage() {
  const navigate = useNavigate()

  const [state, setState] = useState<CameraState>('idle')
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState('')
  const [devices, setDevices] = useState<CameraDevice[]>([])
  const [deviceId, setDeviceId] = useState('')
  const [cameraLabel, setCameraLabel] = useState('')
  const [deviceMessage, setDeviceMessage] = useState('')
  const [canSelectDevice, setCanSelectDevice] = useState(false)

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

  async function openCamera(requestedDeviceId?: string) {
    if (openingRef.current) return
    if (!requestedDeviceId && streamRef.current) return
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
            : { facingMode: { ideal: 'user' } }),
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
    if (
      state !== 'active' ||
      !canSelectDevice ||
      devices.length < 2
    ) {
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

  const selectedDeviceId = devices.some(
    (device) => device.id === deviceId,
  )
    ? deviceId
    : ''

  return (
    <AppScreen activeNavigation="camera">
      <div className="camera-page">
        <header className="camera-header">
          <button
            className="camera-back-button"
            type="button"
            aria-label="Quay lại trang chủ"
            onClick={() => navigate('/home')}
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
            autoPlay
            muted
            playsInline
            controls={state === 'active'}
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

        <p className="camera-privacy-note">
          Đặt phần thân trên và hai tay trong khung hình.
          Đảm bảo khuôn mặt và bàn tay đủ sáng.
        </p>

        {error && (
          <p role="alert" style={{ color: '#b91c1c' }}>
            {error}
          </p>
        )}

        {state === 'idle' && (
          <button
            className="camera-action-button"
            type="button"
            onClick={() => void openCamera()}
          >
            {error ? 'Thử mở camera lại' : 'Mở camera'}
          </button>
        )}

        {state === 'opening' && (
          <button
            className="camera-action-button"
            type="button"
            onClick={stopCamera}
          >
            Hủy mở camera
          </button>
        )}

        {state === 'active' && (
          <>
            <p
              className="camera-privacy-note"
              style={{ overflowWrap: 'anywhere' }}
            >
              Đang dùng: {cameraLabel}
            </p>

            {canSelectDevice && devices.length > 1 ? (
              <>
                <label
                  htmlFor="recognition-camera-device"
                  style={{
                    marginTop: 12,
                    marginBottom: 6,
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  Chọn camera
                </label>

                <select
                  id="recognition-camera-device"
                  value={selectedDeviceId}
                  onChange={(event) => {
                    if (event.target.value) {
                      void openCamera(event.target.value)
                    }
                  }}
                  style={{
                    width: '100%',
                    minHeight: 44,
                    padding: '8px 12px',
                    border: '1px solid #d7e3e0',
                    borderRadius: 10,
                    background: '#fff',
                    color: '#102321',
                    font: 'inherit',
                  }}
                >
                  <option value="" disabled>
                    Camera hiện tại
                  </option>

                  {devices.map((device) => (
                    <option key={device.id} value={device.id}>
                      {device.label}
                    </option>
                  ))}
                </select>

                <button
                  className="camera-action-button"
                  type="button"
                  onClick={switchCamera}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <SwitchCamera size={19} />
                  Đổi camera
                </button>
              </>
            ) : (
              <p className="camera-privacy-note">
                {!canSelectDevice
                  ? 'Trình duyệt chưa hỗ trợ chọn camera cụ thể.'
                  : deviceMessage || 'Đang lấy danh sách camera…'}
              </p>
            )}

            <button
              className="camera-action-button"
              type="button"
              onClick={stopCamera}
              style={{ background: '#b94040' }}
            >
              Tắt camera
            </button>

            {stream && (
              <RecognitionRuntimePanel
                key={stream.id}
                videoRef={videoRef}
              />
            )}
          </>
        )}

        <p className="camera-privacy-note">
          Camera xem trước được tắt khi bạn tắt hoặc rời trang.
          Chức năng nhận diện chỉ chạy khi có sẵn và bạn bấm
          Bắt đầu nhận diện.
        </p>
      </div>
    </AppScreen>
  )
}