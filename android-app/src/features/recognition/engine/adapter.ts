import { FRAME_DIM, HAND_START, fillHands, resampleFlat } from './features'
import type { SignModel } from './model'
import { toSimplified, toStandard } from './normalizer'
import type { Prediction, RecognitionState, TopKItem } from './types'

export interface AdapterOverrides {
  accept?: number
  unknown?: number
  smoothK?: number
}

const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replaceAll('-', '')
    : Math.random().toString(16).slice(2).padEnd(32, '0')

/**
 * Port của ai-pipeline/signtext/inference.py. push(frameFeat) nhận 1 vector 225 / frame và chỉ trả Prediction khi
 * state đổi hoặc có sign mới được chấp nhận (không phát mỗi frame).
 */
export class RecognitionAdapter {
  private buf: Float32Array[] = []
  private hist: string[] = []
  private noHand = 0
  private n = 0
  private lastState: RecognitionState | null = null
  private lastSign: string | null = null
  private counts: Record<string, number> = {}
  private readonly model: SignModel
  private readonly accept: number
  private readonly unknown: number
  private readonly smoothK: number

  constructor(model: SignModel, overrides: AdapterOverrides = {}) {
    this.model = model
    const t = model.meta.thresholds
    this.accept = overrides.accept ?? t.accept
    this.unknown = overrides.unknown ?? t.unknown
    this.smoothK = overrides.smoothK ?? t.smoothK
  }

  reset(): void {
    this.buf = []
    this.hist = []
    this.noHand = 0
    this.n = 0
    this.lastState = null
    this.lastSign = null
    this.counts = {}
  }

  /** Tỉ lệ dự đoán bị từ chối (unknown + low_confidence) / tổng số lần chạy model. */
  rejectRate(): number {
    const total = Object.values(this.counts).reduce((a, b) => a + b, 0)
    return total ? ((this.counts.unknown ?? 0) + (this.counts.low_confidence ?? 0)) / total : 0
  }

  private emit(state: RecognitionState, ts: number, sign: string | null = null, conf = 0, top: TopKItem[] = []): Prediction {
    const { meta } = this.model
    const name = sign === null ? null : (meta.names[meta.classes.indexOf(sign)] ?? null)
    const std = state === 'recognized' && name ? toStandard([name]) : null
    return {
      predictionId: newId(),
      state,
      signId: sign,
      signName: name,
      confidence: Math.round(conf * 1e4) / 1e4,
      topK: top,
      modelVersion: meta.modelVersion,
      preprocessingVersion: meta.preprocessingVersion,
      timestamp: ts,
      textStandard: std,
      textSimplified: std ? toSimplified(std) : null,
    }
  }

  private transition(state: RecognitionState, ts: number): Prediction | null {
    if (state === this.lastState) return null
    this.lastState = state
    return this.emit(state, ts)
  }

  push(feat: Float32Array, ts: number = Date.now() / 1000): Prediction | null {
    const { thresholds: th, classes, names } = this.model.meta
    let hasHand = false
    for (let i = HAND_START; i < FRAME_DIM; i++) {
      if (feat[i] !== 0) {
        hasHand = true
        break
      }
    }
    if (!hasHand) {
      this.noHand += 1
      if (this.noHand < th.noHandFrames) return null
      this.buf = []
      this.hist = []
      this.lastSign = null // tay biến mất = ranh giới giữa 2 sign
      return this.transition('no_hand', ts)
    }
    this.noHand = 0
    this.buf.push(feat)
    if (this.buf.length > th.window) this.buf.shift()
    this.n += 1
    if (this.buf.length < th.minFill) return this.transition('loading', ts)
    if (this.n % th.stride) return null

    const recent = this.buf.slice(-th.minFill)
    let motion = 0
    for (let f = 1; f < recent.length; f++)
      for (let j = HAND_START; j < FRAME_DIM; j++) motion += Math.abs(recent[f][j] - recent[f - 1][j])
    if (motion / ((recent.length - 1) * (FRAME_DIM - HAND_START)) < th.idleMotion) {
      this.lastSign = null
      return this.transition('idle', ts)
    }

    let p: Float64Array
    try {
      const frames = this.model.meta.preprocessingVersion === 'pp1' ? this.buf : fillHands(this.buf)
      p = this.model.predictProba(resampleFlat(frames, this.model.meta.T))
    } catch {
      return this.transition('model_error', ts)
    }
    const order = Array.from(p.keys())
      .sort((a, b) => p[b] - p[a])
      .slice(0, 3)
    const top: TopKItem[] = order.map((i) => ({ signId: classes[i], signName: names[i], confidence: Math.round(p[i] * 1e4) / 1e4 }))
    const sign = classes[order[0]]
    const conf = p[order[0]]
    const state: RecognitionState = conf < this.unknown ? 'unknown' : conf < this.accept ? 'low_confidence' : 'recognized'
    this.counts[state] = (this.counts[state] ?? 0) + 1
    this.hist.push(`${state}:${sign}`)
    if (this.hist.length > this.smoothK) this.hist.shift()
    if (state !== 'recognized') {
      if (state === this.lastState) return null // không spam: chỉ phát khi state đổi
      this.lastState = state
      return this.emit(state, ts, state === 'low_confidence' ? sign : null, conf, top)
    }
    if (this.hist.length < this.smoothK || this.hist.some((h) => h !== `recognized:${sign}`)) return null
    if (sign === this.lastSign) return null // dedup
    this.lastSign = sign
    this.lastState = 'recognized'
    return this.emit('recognized', ts, sign, conf, top)
  }
}
