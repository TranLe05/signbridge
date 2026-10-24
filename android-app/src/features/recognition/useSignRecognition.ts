import { useCallback, useEffect, useRef, useState } from 'react'
import { FilesetResolver, HolisticLandmarker } from '@mediapipe/tasks-vision'

import { RecognitionAdapter } from './engine/adapter'
import { frameFeat } from './engine/features'
import { loadModel } from './engine/model'
import type { SignModel } from './engine/model'
import type { Prediction, RecognitionState } from './engine/types'

export type CameraStatus = 'idle' | 'starting' | 'running' | 'denied' | 'error'

const BASE = import.meta.env.BASE_URL
let modelPromise: Promise<SignModel> | null = null
let landmarkerPromise: Promise<HolisticLandmarker> | null = null

const getModel = () => (modelPromise ??= loadModel(`${BASE}models/signtext`))
const getLandmarker = () =>
  (landmarkerPromise ??= FilesetResolver.forVisionTasks(`${BASE}mediapipe/wasm`).then((fileset) =>
    HolisticLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${BASE}models/holistic_landmarker.task` },
      runningMode: 'VIDEO',
    }),
  ))

/**
 * Camera -> MediaPipe Holistic -> RecognitionAdapter, chạy hoàn toàn trên thiết bị.
 * `sourceUrl` (chỉ khi dev) phát một file video thay camera để kiểm thử không cần webcam.
 */
export function useSignRecognition(onRecognized: (p: Prediction) => void) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<CameraStatus>('idle')
  const [state, setState] = useState<RecognitionState | null>(null)
  const [message, setMessage] = useState('')
  const stopRef = useRef<() => void>(() => {})
  const onRecognizedRef = useRef(onRecognized)
  useEffect(() => {
    onRecognizedRef.current = onRecognized
  }, [onRecognized])

  const stop = useCallback(() => {
    stopRef.current()
    stopRef.current = () => {}
    setStatus('idle')
    setState(null)
  }, [])

  const start = useCallback(
    async (sourceUrl?: string) => {
      const video = videoRef.current
      if (!video) return
      setStatus('starting')
      setMessage('')
      let stream: MediaStream | null = null
      try {
        const [model, landmarker] = await Promise.all([getModel(), getLandmarker()])
        if (sourceUrl) {
          video.src = sourceUrl
          video.loop = true
        } else {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
              audio: false,
            })
          } catch (e) {
            const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
            setStatus(denied ? 'denied' : 'error')
            setMessage(denied ? 'Chưa được cấp quyền camera.' : 'Không mở được camera trên thiết bị này.')
            return
          }
          video.srcObject = stream
        }
        await video.play()

        const adapter = new RecognitionAdapter(model)
        let raf = 0
        let alive = true
        let lastTime = -1
        const tick = () => {
          if (!alive) return
          if (video.readyState >= 2 && video.currentTime !== lastTime) {
            lastTime = video.currentTime
            try {
              const r = landmarker.detectForVideo(video, performance.now())
              const pred = adapter.push(frameFeat(r.poseLandmarks[0], r.leftHandLandmarks[0], r.rightHandLandmarks[0]))
              if (pred) {
                setState(pred.state)
                if (pred.state === 'recognized') onRecognizedRef.current(pred)
              }
            } catch {
              setState('model_error')
            }
          }
          raf = requestAnimationFrame(tick)
        }
        stopRef.current = () => {
          alive = false
          cancelAnimationFrame(raf)
          stream?.getTracks().forEach((t) => t.stop())
          video.pause()
          video.srcObject = null
          video.removeAttribute('src')
        }
        setStatus('running')
        setState('loading')
        raf = requestAnimationFrame(tick)
      } catch {
        stream?.getTracks().forEach((t) => t.stop())
        setStatus('error')
        setMessage('Chưa tải được mô hình nhận diện. Kiểm tra kết nối rồi thử lại.')
      }
    },
    [],
  )

  useEffect(() => () => stopRef.current(), [])

  return { videoRef, status, state, message, start, stop }
}
