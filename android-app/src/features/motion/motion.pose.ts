import type {
  PoseData,
  PoseFrame,
  PoseLandmark,
} from './motion.types'

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isPositiveNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0
}

function isLandmark(value: unknown): value is PoseLandmark {
  return (
    isRecord(value) &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y) &&
    isFiniteNumber(value.z) &&
    (value.v === undefined || isFiniteNumber(value.v))
  )
}

function isPoints(
  value: unknown,
  expectedLength: number,
): boolean {
  return (
    Array.isArray(value) &&
    (value.length === 0 || value.length === expectedLength) &&
    value.every(isLandmark)
  )
}

function isFrame(value: unknown): value is PoseFrame {
  if (
    !isRecord(value) ||
    !isFiniteNumber(value.t) ||
    value.t < 0 ||
    !isPoints(value.body, 33)
  ) {
    return false
  }

  const fields = [
    ['body_world', 33],
    ['right_hand', 21],
    ['left_hand', 21],
    ['right_hand_world', 21],
    ['left_hand_world', 21],
  ] as const

  for (const [field, count] of fields) {
    const points = value[field]

    if (
      points !== undefined &&
      points !== null &&
      !isPoints(points, count)
    ) {
      return false
    }
  }

  const matrix = value.head_matrix

  if (
    matrix !== undefined &&
    matrix !== null &&
    (
      !Array.isArray(matrix) ||
      matrix.length !== 16 ||
      !matrix.every(isFiniteNumber)
    )
  ) {
    return false
  }

  return true
}

export function parsePoseData(value: unknown): PoseData {
  if (
    !isRecord(value) ||
    typeof value.word !== 'string' ||
    !value.word.trim() ||
    !isPositiveNumber(value.fps) ||
    !isPositiveNumber(value.video_width) ||
    !isPositiveNumber(value.video_height) ||
    !Number.isSafeInteger(value.n_frames) ||
    !Array.isArray(value.frames) ||
    value.frames.length < 2 ||
    value.n_frames !== value.frames.length ||
    !value.frames.every(isFrame)
  ) {
    throw new Error('Dữ liệu chuyển động không đúng định dạng.')
  }

  const frames = value.frames

  for (let index = 1; index < frames.length; index += 1) {
    if (frames[index].t <= frames[index - 1].t) {
      throw new Error(
        'Thứ tự thời gian trong dữ liệu chuyển động không hợp lệ.',
      )
    }
  }

  return {
    word: value.word,
    fps: value.fps,
    video_width: value.video_width,
    video_height: value.video_height,
    n_frames: frames.length,
    frames,
  }
}

export async function loadPoseData(
  url: string,
  signal: AbortSignal,
): Promise<PoseData> {
  signal.throwIfAborted()

  const response = await fetch(url, {
    signal,
    headers: {
      Accept: 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(
      `Không tải được dữ liệu chuyển động: HTTP ${response.status}.`,
    )
  }

  const body: unknown = await response.json()

  signal.throwIfAborted()

  return parsePoseData(body)
}