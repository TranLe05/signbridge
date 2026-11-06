import {
  TEXT_TO_SIGN_MAX_LENGTH,
  type TextToSignResult,
  type TextToSignToken,
} from './text-to-sign.service'

export type SequencePlaybackSpeed = 0.5 | 1 | 1.5

export type SequencePlaybackState =
  | 'ready'
  | 'playing'
  | 'paused'
  | 'ended'

export interface SequenceClipReference {
  readonly tokenIndex: number
  readonly motionIndex: number
  readonly motionId: string
  readonly signId: string
  readonly caption: string
}

export interface SequencePlaybackSnapshot {
  state: SequencePlaybackState
  clipIndex: number
  speed: SequencePlaybackSpeed
}

export interface SequencePlayback {
  play(): Promise<void>
  pause(): Promise<void>
  replay(): Promise<void>
  seekClip(index: number): Promise<void>
  setSpeed(speed: SequencePlaybackSpeed): Promise<void>

  // Phải an toàn khi gọi nhiều lần.
  dispose(): void
}

export interface SequencePlaybackLoadOptions {
  signal: AbortSignal
  onUpdate(snapshot: SequencePlaybackSnapshot): void
  onError(error: unknown): void
  /** Preloaded playlist UI advances mixed video/avatar steps explicitly. */
  stopAfterClip?: boolean
}

export interface SequencePlaybackAdapter {
  /** Optional bounded, abortable preparation while the user reviews the converted text. */
  preload?(clips: readonly SequenceClipReference[], signal: AbortSignal): Promise<void>

  /**
   * Giao diện nội bộ FE dành cho renderer avatar.
   *
   * Renderer phải:
   * - Resolve motionId thành tài nguyên thật.
   * - Phát clips theo đúng thứ tự, không tự bỏ clip.
   * - Chỉ resolve load khi avatar và clip đầu đã sẵn sàng.
   * - Phát snapshot khi trạng thái/clip/tốc độ thực thay đổi.
   * - Chuyển clip dựa trên kết thúc chuyển động thật,
   *   không dựa trên timer giả trong UI.
   * - Dừng tải/phát và giải phóng tài nguyên khi signal bị hủy.
   * - Không phát callback sau dispose.
   *
   * Adapter tự kiểm tra skeleton/rig/motion tương thích.
   * UI không đoán URL asset từ motionId.
   */
  load(
    container: HTMLDivElement,
    clips: readonly SequenceClipReference[],
    options: SequencePlaybackLoadOptions,
  ): Promise<SequencePlayback>
}

export class SequenceMotionMissingError extends Error {
  constructor() {
    super('Chuỗi ký hiệu chưa có đủ chuyển động để phát.')
    this.name = 'SequenceMotionMissingError'
  }
}

let sequencePlaybackAdapter: SequencePlaybackAdapter | null = null

export function configureSequencePlaybackAdapter(
  adapter: SequencePlaybackAdapter | null,
): void {
  sequencePlaybackAdapter = adapter
}

export function getSequencePlaybackAdapter():
  | SequencePlaybackAdapter
  | null {
  return sequencePlaybackAdapter
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isNonEmptyString(value)
}

function isToken(value: unknown): value is TextToSignToken {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.token) ||
    !isNullableString(value.signId) ||
    !isNullableString(value.signName) ||
    !Array.isArray(value.motionIds) ||
    !value.motionIds.every(isNonEmptyString)
  ) {
    return false
  }

  switch (value.status) {
    case 'resolved':
      return (
        isNonEmptyString(value.signId) &&
        isNonEmptyString(value.signName) &&
        value.motionIds.length > 0
      )

    case 'missing_motion':
      return (
        isNonEmptyString(value.signId) &&
        isNonEmptyString(value.signName) &&
        value.motionIds.length === 0
      )

    case 'unknown_token':
    case 'missing_sign':
      return (
        value.signId === null &&
        value.signName === null &&
        value.motionIds.length === 0
      )

    default:
      return false
  }
}

/**
 * Kiểm tra sequence khi nhận từ trạng thái điều hướng.
 * Không lấy câu mẫu thay thế khi dữ liệu không hợp lệ.
 */
export function parseAvatarSequence(
  value: unknown,
): TextToSignResult {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.sourceText) ||
    value.sourceText.length > TEXT_TO_SIGN_MAX_LENGTH ||
    !Array.isArray(value.sequence) ||
    !value.sequence.every(isToken)
  ) {
    throw new Error('Dữ liệu chuỗi ký hiệu không hợp lệ.')
  }

  return {
    sourceText: value.sourceText,
    sequence: value.sequence.map((item) => ({
      ...item,
      motionIds: [...item.motionIds],
    })),
  }
}

/**
 * Giữ nguyên thứ tự token và các motion trong từng token.
 * Không âm thầm bỏ qua thành phần chưa sẵn sàng.
 */
export function buildSequenceClips(
  result: TextToSignResult,
): SequenceClipReference[] {
  if (result.sequence.length === 0) {
    throw new SequenceMotionMissingError()
  }

  const clips: SequenceClipReference[] = []

  result.sequence.forEach((item, tokenIndex) => {
    if (
      item.status !== 'resolved' ||
      !item.signId ||
      !item.signName ||
      item.motionIds.length === 0
    ) {
      throw new SequenceMotionMissingError()
    }

    const signId = item.signId

    item.motionIds.forEach((motionId, motionIndex) => {
      if (!motionId.trim()) {
        throw new SequenceMotionMissingError()
      }

      clips.push({
        tokenIndex,
        motionIndex,
        motionId,
        signId,
        caption: item.token,
      })
    })
  })

  return clips
}

/**
 * Chỉ chấp nhận tiến độ và tốc độ do renderer trả về.
 */
export function parseSequencePlaybackSnapshot(
  value: unknown,
  clipCount: number,
  options: { stopAfterClip?: boolean } = {},
): SequencePlaybackSnapshot {
  if (
    !Number.isSafeInteger(clipCount) ||
    clipCount <= 0 ||
    !isRecord(value) ||
    (
      value.state !== 'ready' &&
      value.state !== 'playing' &&
      value.state !== 'paused' &&
      value.state !== 'ended'
    ) ||
    typeof value.clipIndex !== 'number' ||
    !Number.isSafeInteger(value.clipIndex) ||
    value.clipIndex < 0 ||
    value.clipIndex >= clipCount ||
    (
      value.speed !== 0.5 &&
      value.speed !== 1 &&
      value.speed !== 1.5
    ) ||
    (
      value.state === 'ended' &&
      !options.stopAfterClip &&
      value.clipIndex !== clipCount - 1
    )
  ) {
    throw new Error('Trạng thái phát avatar không hợp lệ.')
  }

  return {
    state: value.state,
    clipIndex: value.clipIndex,
    speed: value.speed,
  }
}