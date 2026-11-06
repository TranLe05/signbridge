import { motionAssetUrl } from '../motion/asset-url'
import type { CatalogMotion } from './catalog.type'

export type MotionSpeed = 0.5 | 1 | 1.5

export interface MotionSource {
  id: string
  signId: string
  region: string
  assetUrl: string
  clipName: string
  skeletonVersion: string
  motionVersion: string
  durationMs: number
  sampleRate: number
  entryPoseKey: string | null
  exitPoseKey: string | null
  faceTrack: boolean
  validationStatus: string
}

export interface MotionPlayback {
  play(): void
  pause(): void
  replay(): void
  setSpeed(speed: MotionSpeed): void
  dispose(): void
}

export interface MotionDriver {
  supports(source: MotionSource): boolean

  load(
    source: MotionSource,
    signal: AbortSignal,
  ): Promise<MotionPlayback>
}

export type MotionLoadResult =
  | { status: 'missing'; message: string }
  | { status: 'unavailable'; message: string }
  | { status: 'failed'; message: string }
  | {
      status: 'available'
      source: MotionSource
      playback: MotionPlayback
    }

function toMotionSource(motion: CatalogMotion): MotionSource | null {
  let assetUrl: URL

  try {
    // Chỉ nhận URL tuyệt đối; không đoán host cho đường dẫn tương đối.
    assetUrl = new URL(motionAssetUrl(motion))
  } catch {
    return null
  }

  if (
    !['https:', 'http:'].includes(assetUrl.protocol) ||
    assetUrl.username ||
    assetUrl.password
  ) {
    return null
  }

  return {
    id: motion.id,
    signId: motion.signId,
    region: motion.region,
    assetUrl: assetUrl.href,
    clipName: motion.clipName,
    skeletonVersion: motion.skeletonVersion,
    motionVersion: motion.motionVersion,
    durationMs: motion.durationMs,
    sampleRate: motion.sampleRate,
    entryPoseKey: motion.entryPoseKey,
    exitPoseKey: motion.exitPoseKey,
    faceTrack: motion.faceTrack,
    validationStatus: motion.validationStatus,
  }
}

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) {
    throw new DOMException('Đã hủy tải chuyển động.', 'AbortError')
  }
}

export async function loadMotion(
  motions: readonly CatalogMotion[],
  options: {
    region: string
    signal: AbortSignal
    driver?: MotionDriver
  },
): Promise<MotionLoadResult> {
  const { region, signal, driver } = options

  throwIfAborted(signal)

  if (motions.length === 0) {
    return {
      status: 'missing',
      message: 'Ký hiệu này chưa có dữ liệu chuyển động.',
    }
  }

  // Ưu tiên đúng vùng, sau đó mới dùng chuyển động không gắn vùng.
  // Không tự thay bằng chuyển động của một vùng khác.
  const candidates = motions
    .filter((motion) => motion.region === region || motion.region === '')
    .sort(
      (a, b) =>
        Number(b.region === region) - Number(a.region === region),
    )

  if (candidates.length === 0) {
    return {
      status: 'missing',
      message: 'Chưa có chuyển động cho vùng đã chọn.',
    }
  }

  const sources: MotionSource[] = []

  for (const candidate of candidates) {
    const source = toMotionSource(candidate)
    if (source) sources.push(source)
  }

  if (sources.length === 0) {
    return {
      status: 'unavailable',
      message: 'Chưa có tệp chuyển động có thể tải.',
    }
  }

  if (!driver) {
    return {
      status: 'unavailable',
      message: 'Phần phát chuyển động chưa sẵn sàng.',
    }
  }

  try {
    const source = sources.find((item) => driver.supports(item))

    if (!source) {
      return {
        status: 'unavailable',
        message: 'Chuyển động này chưa được trình phát hỗ trợ.',
      }
    }

    const playback = await driver.load(source, signal)

    if (signal.aborted) {
      playback.dispose()
      throwIfAborted(signal)
    }

    return {
      status: 'available',
      source,
      playback,
    }
  } catch (error) {
    throwIfAborted(signal)

    // Giữ lỗi kỹ thuật ở driver; UI nhận thông báo dễ hiểu.
    void error

    return {
      status: 'failed',
      message: 'Không tải được chuyển động. Vui lòng thử lại.',
    }
  }
}