import {
  FilesetResolver,
  HolisticLandmarker,
} from '@mediapipe/tasks-vision'

import {
  RecognitionAdapter as ModelRecognitionEngine,
} from './engine/adapter'
import { frameFeat } from './engine/features'
import { loadModel, type SignModel } from './engine/model'
import type { Prediction } from './engine/types'

import type {
  RecognitionAdapter,
  RecognitionResult,
  RecognitionRuntimeState,
  RecognitionSession,
  RecognitionSnapshot,
} from './recognition.adapter'

const BASE = import.meta.env.BASE_URL

const STATE_MAP: Record<
  Prediction['state'],
  RecognitionRuntimeState
> = {
  loading: 'processing',
  no_hand: 'no_hand',
  idle: 'idle',
  low_confidence: 'low_confidence',
  unknown: 'unknown',
  recognized: 'recognized',
  model_error: 'model_error',
}

interface OnDeviceResult extends RecognitionResult {
  aiSignId: string | null
  modelVersion: string
  preprocessingVersion: string
  aiTopK: Prediction['topK']
}

let modelPromise: Promise<SignModel> | null = null

function getModel(): Promise<SignModel> {
  if (modelPromise) return modelPromise

  const request = loadModel(`${BASE}models/signtext`)
  modelPromise = request

  void request.catch(() => {
    if (modelPromise === request) {
      modelPromise = null
    }
  })

  return request
}

function abortError(): DOMException {
  return new DOMException(
    'Đã hủy khởi động nhận diện.',
    'AbortError',
  )
}

export function predictionToSnapshot(
  prediction: Prediction,
): RecognitionSnapshot {
  const state = STATE_MAP[prediction.state]
  const timestamp = new Date(
    prediction.timestamp * 1000,
  ).toISOString()

  if (
    state !== 'recognized' &&
    state !== 'low_confidence' &&
    state !== 'unknown'
  ) {
    return {
      state,
      timestamp,
      result: null,
    }
  }

  const result: OnDeviceResult = {
    resultId: prediction.predictionId,

    // Mã lớp AI chưa được ánh xạ sang UUID catalog BE.
    signId: null,
    aiSignId: prediction.signId,

    signName: prediction.signName,
    confidence: prediction.confidence,

    topK: prediction.topK.map((candidate) => ({
      signId: null,
      signName: candidate.signName,
      confidence: candidate.confidence,
    })),

    aiTopK: prediction.topK.map((candidate) => ({
      ...candidate,
    })),

    rawTokens:
      state === 'recognized' && prediction.signName
        ? [prediction.signName]
        : [],

    textStandard: prediction.textStandard,
    textSimplified: prediction.textSimplified,

    normalization:
      prediction.textStandard || prediction.textSimplified
        ? 'available'
        : 'unavailable',

    modelVersion: prediction.modelVersion,
    preprocessingVersion: prediction.preprocessingVersion,
  }

  return {
    state,
    timestamp,
    result,
  }
}

export const onDeviceRecognitionAdapter: RecognitionAdapter = {
  processingMode: 'on_device',
  async start(video, options): Promise<RecognitionSession> {
    const { signal, onUpdate, onError } = options

    if (signal.aborted) throw abortError()

    let disposed = false
    let frameId: number | null = null
    let landmarker: HolisticLandmarker | null = null

    function dispose(): void {
      if (disposed) return
      disposed = true

      signal.removeEventListener('abort', dispose)

      if (frameId !== null) {
        cancelAnimationFrame(frameId)
        frameId = null
      }

      const task = landmarker
      landmarker = null

      try {
        task?.close()
      } catch {
        // Camera được màn Camera quản lý riêng.
      }
    }

    signal.addEventListener('abort', dispose, { once: true })

    try {
      const [model, fileset] = await Promise.all([
        getModel(),
        FilesetResolver.forVisionTasks(
          `${BASE}mediapipe/wasm`,
        ),
      ])

      if (disposed || signal.aborted) throw abortError()

      const task = await HolisticLandmarker.createFromOptions(
        fileset,
        {
          baseOptions: {
            modelAssetPath:
              `${BASE}models/holistic_landmarker.task`,
          },
          runningMode: 'VIDEO',
        },
      )

      if (disposed || signal.aborted) {
        task.close()
        throw abortError()
      }

      landmarker = task

      const engine = new ModelRecognitionEngine(model)
      let lastVideoTime = -1
      let framesProcessed = 0
      let lastReport = -Infinity
      let latest: RecognitionSnapshot = { state: 'processing', timestamp: new Date().toISOString(), result: null }

      function fail(cause: unknown): void {
        if (disposed || signal.aborted) return

        dispose()
        onError(cause)
      }

      function tick(): void {
        frameId = null

        if (disposed || signal.aborted) return

        try {
          if (
            video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
            !video.paused &&
            !video.ended &&
            video.currentTime !== lastVideoTime
          ) {
            lastVideoTime = video.currentTime

            const landmarks = task.detectForVideo(
              video,
              performance.now(),
            )

            const features = frameFeat(
              landmarks.poseLandmarks[0],
              landmarks.leftHandLandmarks[0],
              landmarks.rightHandLandmarks[0],
            )

            const prediction = engine.push(
              features,
              Date.now() / 1000,
            )

            framesProcessed += 1
            if (prediction) {
              if (prediction.state === 'model_error') {
                fail(new Error('Mô hình nhận diện gặp lỗi.'))
                return
              }

              latest = predictionToSnapshot(prediction)
            }
            const now = performance.now()
            if (prediction || now - lastReport >= 1000) {
              lastReport = now
              onUpdate({ ...latest, diagnostics: {
                framesProcessed,
                poseDetected: (landmarks.poseLandmarks[0]?.length ?? 0) >= 33,
                leftHandDetected: (landmarks.leftHandLandmarks[0]?.length ?? 0) >= 21,
                rightHandDetected: (landmarks.rightHandLandmarks[0]?.length ?? 0) >= 21,
              } })
            }
          }
        } catch (cause) {
          fail(cause)
          return
        }

        if (!disposed && !signal.aborted) {
          frameId = requestAnimationFrame(tick)
        }
      }

      onUpdate({
        state: 'processing',
        timestamp: new Date().toISOString(),
        result: null,
      })

      if (disposed || signal.aborted) throw abortError()

      frameId = requestAnimationFrame(tick)

      return { dispose }
    } catch (cause) {
      dispose()
      throw cause
    }
  },
}
